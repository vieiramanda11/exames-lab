import {
  HttpException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import PDFParser from 'pdf2json';
import type {
  ExtractorStrategy,
  PdfExtractor,
  RawExtraction,
} from '../extractors/pdf-extractor.interface';
import type { ExamItemInput, ExamReportInput } from '../report.types';
import { slugify } from './slugify';
import { isNumericToken, splitValueUnit, parseBrazilianNumber } from './number';
import { parseNumericReference, parseReference } from './reference-parser';
import { inferPanelKey } from './panel-map';
import { inferExamType, FALLBACK_EXAM_TYPE } from './exam-type-map';

interface Token {
  x: number;
  text: string;
}
interface Row {
  y: number;
  tokens: Token[];
  text: string;
}

const KNOWN_LABS = ['Sao Marcos', 'Hermes Pardini'];
const CATEGORICAL_VOCAB =
  /\b(nao reagente|reagente|nao detectado|detectado|negativo|positivo|ausente|presente|normal|indeterminado|inconclusivo|amarelo|castanho|limpido|turvo|claro|pastosa|amorfa|escass[oa]s?)\b/i;
const NON_ITEM_LINE =
  /(valores? de referencia|exame\s+resultado|laborator|responsavel tecnic|assinatura|crm|crfmg|crf-mg|crbm|cnes|cnpj|pagina|p[aá]gina|\(material|material\s*[-:]|\(m[eé]todo|metodo|m[eé]todo|resultado anterior|www\.|foiassinado|assinado (digitalmente|eletronicamente)|^responsavel\b|impress[aã]o|solicitante|data de nascimento|end\.|telefone|cep:|^por\b|\bem \d{2}\/\d{2}|para converter|implementing|race[- ]free|ckd)/i;
const UNIT_LIKE = /^[%µμA-Za-z][%µμA-Za-z0-9/.,^-]*$/;
// This lab prints " A A " between the measured result and the reference range.
const RESULT_REF_DELIMITER = /\s+A\s+A\s+/;
// Item names that are actually reference-line / narrative fragments, not analytes.
const GENERIC_NAME_HEAD = new Set([
  'resultado', 'resultados', 'de', 'a', 'ate', 'valor', 'valores', 'por',
  'para', 'mulher', 'mulheres', 'homem', 'homens', 'adulto', 'adultos',
  'crianca', 'criancas', 'gestantes', 'pediatricos', 'sangue', 'menos',
  'acima', 'abaixo', 'superior', 'superiores', 'inferior', 'inferiores',
  'apos', 'recem', 'primeiro', 'segundo', 'terceiro', 'os', 'rg', 'cpf',
]);

function isGenericName(itemKey: string): boolean {
  if (!itemKey) return true;
  if (GENERIC_NAME_HEAD.has(itemKey.split('_')[0])) return true;
  // reference-sentence fragments ("colesterol_hdl_superior_a", "..._de", "..._a", "tanner")
  if (/(^|_)(inferior|superior|maior|menor|igual|entre|acima|abaixo)(_|$)/.test(itemKey)) {
    return true;
  }
  if (/_(de|a)$/.test(itemKey) || itemKey === 'tanner') return true;
  return false;
}

function stripAccents(text: string): string {
  return text.normalize('NFD').replace(new RegExp('[\\u0300-\\u036f]', 'g'), '');
}

/** decodeURIComponent that never throws on malformed % sequences (some labs emit them). */
function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    try {
      return decodeURIComponent(text.replace(/%(?![0-9a-fA-F]{2})/g, '%25'));
    } catch {
      return text;
    }
  }
}

/** A unit-ish token: has a letter or %/µ, and isn't a bare number or range word. */
function looksLikeUnit(token: string): boolean {
  if (isNumericToken(token)) return false;
  if (/^(a|ate|até|à)$/i.test(token)) return false;
  return /[%µμ]/.test(token) || /[a-zA-Z]/.test(token);
}

/**
 * Some lab PDFs embed a Type3/custom-glyph font that pdf2json returns "shifted":
 * each ASCII byte X comes back as the code point (X << 8), so "End." arrives as
 * "䔀渀搀⸀". Recover the original byte for any such char; leave normal text alone.
 */
function demojibake(text: string): string {
  let out = '';
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    out += c > 0xff && (c & 0xff) === 0 ? String.fromCharCode(c >> 8) : ch;
  }
  return out;
}

@Injectable()
export class HeuristicExtractor implements PdfExtractor {
  readonly strategy: ExtractorStrategy = 'heuristic';

  async extract(file: Express.Multer.File): Promise<RawExtraction> {
    let rows: Row[];
    try {
      rows = await this.parseRows(file.buffer);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw new UnprocessableEntityException(
        'Nao foi possivel ler o PDF (arquivo invalido ou corrompido). Tente a extracao por IA.',
      );
    }
    if (rows.length === 0) {
      throw new UnprocessableEntityException(
        'Nenhum texto encontrado no PDF (parece ser digitalizado). Use a extracao por IA.',
      );
    }

    const fullText = rows.map((r) => r.text).join('\n');
    const labName = this.detectLab(fullText);
    const { collectedAt, reportedAt } = this.detectDates(fullText);

    const reports = this.buildReports(rows, labName, collectedAt, reportedAt);
    if (reports.length === 0 || reports.every((r) => r.items.length === 0)) {
      throw new UnprocessableEntityException(
        'Nao foi possivel extrair itens deste PDF por regras. Tente a extracao por IA.',
      );
    }

    return { reports: reports.filter((r) => r.items.length > 0) };
  }

  // --- pdf2json: buffer -> rows of positioned tokens -------------------------

  private parseRows(buffer: Buffer): Promise<Row[]> {
    return new Promise((resolve, reject) => {
      const parser = new PDFParser();
      parser.on('pdfParser_dataError', (err: Error | { parserError: Error }) =>
        reject(err instanceof Error ? err : err.parserError),
      );
      parser.on('pdfParser_dataReady', (data: unknown) => {
        try {
          resolve(this.reconstructRows(data));
        } catch (e) {
          reject(e as Error);
        }
      });
      try {
        parser.parseBuffer(buffer);
      } catch (e) {
        reject(e as Error);
      }
    });
  }

  private reconstructRows(data: unknown): Row[] {
    const pages = (data as { Pages?: unknown[] }).Pages ?? [];
    const rows: Row[] = [];

    for (const page of pages) {
      const texts = (page as { Texts?: unknown[] }).Texts ?? [];
      const byLine = new Map<number, Token[]>();

      for (const t of texts) {
        const item = t as { x: number; y: number; R?: { T: string }[] };
        const text = demojibake((item.R ?? []).map((r) => safeDecode(r.T)).join(''))
          // strip NUL and other C0 control chars (Postgres text can't store 0x00)
          .replace(new RegExp('[\\u0000-\\u001f\\u007f]', 'g'), '')
          .trim();
        if (!text) continue;
        const key = Math.round(item.y * 2) / 2; // 0.5 tolerance
        const bucket = byLine.get(key) ?? [];
        bucket.push({ x: item.x, text });
        byLine.set(key, bucket);
      }

      for (const [y, tokens] of byLine) {
        tokens.sort((a, b) => a.x - b.x);
        rows.push({ y, tokens, text: tokens.map((t) => t.text).join(' ') });
      }
    }

    return rows;
  }

  // --- header detection ------------------------------------------------------

  private detectLab(text: string): string {
    const normalized = stripAccents(text).toLowerCase();
    for (const lab of KNOWN_LABS) {
      if (normalized.includes(stripAccents(lab).toLowerCase())) return lab;
    }
    if (/pardini|vespasiano/.test(normalized)) return 'Hermes Pardini';
    return 'Laboratorio';
  }

  private detectDates(text: string): { collectedAt: string; reportedAt?: string } {
    const normalized = stripAccents(text).toLowerCase();
    // Prefer a date next to "coleta"; otherwise the first date in the document.
    const nearColeta = normalized.match(
      /coleta[^0-9]{0,15}(\d{2})\/(\d{2})\/(\d{4})/,
    );
    const all = [...text.matchAll(/(\d{2})\/(\d{2})\/(\d{4})/g)];
    const iso = (m: RegExpMatchArray) => `${m[3]}-${m[2]}-${m[1]}`;

    const collectedAt = nearColeta
      ? iso(nearColeta)
      : all.length > 0
        ? iso(all[0])
        : new Date().toISOString().slice(0, 10);
    return { collectedAt };
  }

  // --- item parsing ----------------------------------------------------------

  private buildReports(
    rows: Row[],
    labName: string,
    collectedAt: string,
    reportedAt: string | undefined,
  ): ExamReportInput[] {
    const buckets = new Map<string, ExamItemInput[]>();
    let currentType = FALLBACK_EXAM_TYPE;
    let currentAnalyte: string | null = null; // section title, used to name narrative results
    let skipping = false; // set after "Fontes:" (bibliography), reset at next section
    let whiteSeries = false; // Sao Marcos "Serie Branca" has %+absolute columns

    const push = (item: ExamItemInput | null) => {
      if (!item || isGenericName(item.itemKey)) return;
      const list = buckets.get(currentType) ?? [];
      if (!list.some((e) => e.itemKey === item.itemKey)) {
        list.push(item); // dedupe repeated lines within a report
        buckets.set(currentType, list);
      }
    };

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const t = stripAccents(row.text).toLowerCase();

      const header = this.asSectionHeader(row);
      if (header) {
        currentType = header;
        skipping = false;
        if (!buckets.has(currentType)) buckets.set(currentType, []);
      }

      if (/serie branca/.test(t)) whiteSeries = true;
      else if (/serie vermelha|contagem de plaquetas/.test(t)) whiteSeries = false;

      if (/^fontes/.test(t)) {
        skipping = true;
        continue;
      }
      if (skipping) continue;

      // A short label line (no value) names the analyte for a following "RESULTADO:".
      if (this.isTitleLine(row)) {
        currentAnalyte = row.text.replace(/\([^)]*\)/g, ' ').trim();
        continue;
      }

      // Bilirubin block (Hermes): one "BILIRRUBINAS" title, then DIRETA/INDIRETA/
      // TOTAL sub-values, then per-fraction reference lines.
      if (
        currentAnalyte &&
        /bilirrubina/.test(stripAccents(currentAnalyte).toLowerCase()) &&
        /^resultado/.test(t)
      ) {
        const block = this.parseBilirubinBlock(rows, i);
        block.items.forEach(push);
        i = block.endIndex;
        continue;
      }

      // Narrative format (Hermes): "RESULTADO: <value> <unit>" — named by the
      // section title, with the reference on a following "VALOR DE REFERENCIA" line.
      if (/^resultado[\s:]/.test(t)) {
        push(this.parseNarrative(row, rows, i, currentAnalyte, currentType));
        continue;
      }

      if (this.isNoise(row.text)) continue;

      push(
        whiteSeries
          ? this.parseWhiteSeries(row, currentType)
          : this.parseItem(row, currentType),
      );
    }

    return [...buckets.entries()]
      .filter(([, items]) => items.length > 0)
      .map(([examType, items]) => ({
        id: `${slugify(labName)}-${collectedAt}-${examType}`,
        examType,
        collectedAt,
        reportedAt,
        labName,
        items,
      }));
  }

  private isNoise(text: string): boolean {
    if (text.replace(/\s/g, '').length < 3) return true;
    if (NON_ITEM_LINE.test(stripAccents(text).toLowerCase())) return true;
    if (/^[\d/.\s:%-]+$/.test(text)) return true; // date/number-only line
    return false;
  }

  /** A short line that names a known exam section (no measured value). */
  private asSectionHeader(row: Row): string | null {
    if (row.tokens.length > 6) return null;
    if (row.tokens.some((t) => isNumericToken(t.text))) return null;
    // ignore parentheticals like "(Material: ...)" when matching the section name
    const title = row.text.replace(/\([^)]*\)/g, ' ').trim();
    if (!title) return null;
    const type = inferExamType(title);
    return type === FALLBACK_EXAM_TYPE ? null : type;
  }

  /** A short label line (analyte name) with no measured value. */
  private isTitleLine(row: Row): boolean {
    if (row.tokens.length < 1 || row.tokens.length > 6) return false;
    if (row.tokens.some((tok) => isNumericToken(tok.text))) return false;
    const t = stripAccents(row.text).toLowerCase();
    if (NON_ITEM_LINE.test(t)) return false;
    if (/^(resultado|valor|material|metodo|data|coleta|obs|serie|hora|nome|sexo|impress)/.test(t)) {
      return false;
    }
    return /[a-z]/.test(t);
  }

  /** Hermes narrative result: value on this row, reference on a following row. */
  private parseNarrative(
    row: Row,
    rows: Row[],
    index: number,
    analyte: string | null,
    examType: string,
  ): ExamItemInput | null {
    if (!analyte) return null;
    const body = row.text.replace(/^\s*resultado\s*:?\s*/i, '').trim();
    if (!body) return null;

    // Look ahead a few lines for "VALOR DE REFERENCIA: ..." (or just "REFERENCIA:").
    let refText = '';
    for (let j = index + 1; j < Math.min(index + 6, rows.length); j++) {
      const rt = stripAccents(rows[j].text).toLowerCase();
      if (/^resultado[\s:]/.test(rt)) break;
      const m = rows[j].text.match(/refer[eê]ncia\s*:?\s*(.+)$/i);
      if (m) {
        refText = m[1];
        break;
      }
    }

    const itemKey = slugify(analyte);
    const panelKey = inferPanelKey(analyte, examType);
    const parts = body.split(/\s+/);
    const first = splitValueUnit(parts[0]);

    if (first.value !== null) {
      let unit = first.unit;
      if (!unit && parts[1] && looksLikeUnit(parts[1])) unit = parts[1];
      return {
        itemKey,
        itemName: analyte,
        panelKey,
        unit,
        reference: parseNumericReference(refText),
        valueType: 'numeric',
        valueNumeric: first.value,
      };
    }

    // Categorical narrative result (e.g. MTHFR "NEGATIVO - HOMOZIGOTO SELVAGEM").
    return {
      itemKey,
      itemName: analyte,
      panelKey,
      reference: parseReference(refText, 'categorical', body),
      valueType: 'categorical',
      valueText: body,
    };
  }

  /** Hermes bilirubin block: DIRETA/INDIRETA/TOTAL sub-values + per-fraction references. */
  private parseBilirubinBlock(
    rows: Row[],
    start: number,
  ): { items: ExamItemInput[]; endIndex: number } {
    const vals: Record<string, { value: number | null; unit?: string }> = {};
    const refs: Record<string, string> = {};
    let end = start;

    for (let j = start; j < Math.min(start + 22, rows.length); j++) {
      const raw = rows[j].text;
      const t = stripAccents(raw).toLowerCase();
      if (
        j > start &&
        (this.asSectionHeader(rows[j]) ||
          /^(estelaudo|por\b|os valores|end\.|material|metodo|_{3,})/.test(t))
      ) {
        break;
      }
      end = j;

      const body = raw.replace(/^\s*resultado\s*:?\s*/i, '');
      const v = body.match(/^(direta|indireta|total)\s*:?\s*([\d.,]+)\s*(\S+)?/i);
      if (v) {
        vals[v[1].toLowerCase()] = {
          value: parseBrazilianNumber(v[2]),
          unit: v[3],
        };
        continue;
      }
      const r = raw.match(/bilirrubina\s+(direta|indireta|total)\s*:?\s*(.+)/i);
      if (r) refs[r[1].toLowerCase()] = r[2];
    }

    const names: Record<string, string> = {
      total: 'Bilirrubina Total',
      direta: 'Bilirrubina Direta',
      indireta: 'Bilirrubina Indireta',
    };
    const items: ExamItemInput[] = [];
    for (const sub of ['total', 'direta', 'indireta']) {
      const val = vals[sub];
      if (val && val.value !== null) {
        items.push({
          itemKey: `bilirrubina_${sub}`,
          itemName: names[sub],
          panelKey: 'funcao_hepatica',
          unit: val.unit,
          reference: refs[sub] ? parseNumericReference(refs[sub]) : { type: 'range' },
          valueType: 'numeric',
          valueNumeric: val.value,
        });
      }
    }
    return { items, endIndex: end };
  }

  /** Sao Marcos white series: "Name %val absVal ... %ref ... absRef". Take the absolute count. */
  private parseWhiteSeries(row: Row, examType: string): ExamItemInput | null {
    const tokens = row.tokens;
    const firstNum = tokens.findIndex((tok) => isNumericToken(tok.text));
    if (firstNum <= 0) return this.parseItem(row, examType); // no name/number → fallback

    const itemName = tokens
      .slice(0, firstNum)
      .map((tok) => tok.text)
      .join(' ')
      .replace(/[-:\s]+$/, '')
      .trim();
    if (!itemName) return null;

    const nums = tokens
      .filter((tok) => isNumericToken(tok.text))
      .map((tok) => parseBrazilianNumber(tok.text));
    const value = (nums.length >= 2 ? nums[1] : nums[0]) ?? null; // 2nd = absolute count
    if (value === null) return null;

    // The last "min a max" pair on the line is the absolute (/µL) reference.
    const ranges = [...row.text.matchAll(/([\d.,]+)\s*a\s*([\d.,]+)/gi)];
    const reference =
      ranges.length > 0
        ? {
            type: 'range' as const,
            min: parseBrazilianNumber(ranges[ranges.length - 1][1]) ?? undefined,
            minInclusive: true,
            max: parseBrazilianNumber(ranges[ranges.length - 1][2]) ?? undefined,
            maxInclusive: true,
          }
        : { type: 'range' as const };

    return {
      itemKey: slugify(itemName),
      itemName,
      panelKey: inferPanelKey(itemName, examType),
      unit: '/µL',
      reference,
      valueType: 'numeric',
      valueNumeric: value,
    };
  }

  private parseItem(row: Row, examType: string): ExamItemInput | null {
    // Layout used by this lab: "Name: <value> <unit> A A <ref-min> A <ref-max> <unit>"
    const parts = row.text.split(RESULT_REF_DELIMITER);
    if (parts.length >= 2) {
      const item = this.parseDelimited(
        parts[0],
        parts.slice(1).join(' '),
        examType,
      );
      if (item) return item;
    }
    return this.parseGeneric(row, examType);
  }

  /** Result and reference already separated by the " A A " delimiter. */
  private parseDelimited(
    left: string,
    right: string,
    examType: string,
  ): ExamItemInput | null {
    // Name is the text before the first ":"; the rest holds the value(s)/unit.
    const colon = left.indexOf(':');
    const namePart = (colon >= 0 ? left.slice(0, colon) : left).trim();
    const valuePart = colon >= 0 ? left.slice(colon + 1) : left;
    const itemName = namePart.replace(/[-\s]+$/, '').trim();
    if (!itemName || /\d/.test(itemName)) return null;

    // Value = last numeric-bearing token on the left (prefers absolute counts
    // over the relative "%" that some hematology lines print first).
    const valueTokens = valuePart.split(/\s+/).filter(Boolean);
    let value: number | null = null;
    let unit: string | undefined;
    for (const tok of valueTokens) {
      const parsed = splitValueUnit(tok);
      if (parsed.value !== null) {
        value = parsed.value;
        unit = parsed.unit;
      }
    }
    if (value === null) return null;

    // If the unit wasn't glued to the value, take the next unit-like word.
    if (!unit) {
      const standalone = valueTokens.find(
        (t) => !isNumericToken(t) && UNIT_LIKE.test(t) && splitValueUnit(t).value === null,
      );
      if (standalone) unit = standalone;
    }

    return {
      itemKey: slugify(itemName),
      itemName,
      panelKey: inferPanelKey(itemName, examType),
      unit,
      reference: parseNumericReference(right),
      valueType: 'numeric',
      valueNumeric: value,
    };
  }

  /** Fallback parser for layouts without the " A A " delimiter. */
  private parseGeneric(row: Row, examType: string): ExamItemInput | null {
    const tokens = row.tokens;
    const valueIndex = tokens.findIndex((t) => isNumericToken(t.text));

    if (valueIndex > 0) {
      const itemName = tokens
        .slice(0, valueIndex)
        .map((t) => t.text)
        .join(' ')
        .replace(/[-:\s]+$/, '')
        .trim();
      if (!itemName) return null;

      const value = splitValueUnit(tokens[valueIndex].text).value;
      if (value === null) return null;

      const tail = tokens.slice(valueIndex + 1).map((t) => t.text);
      let unit: string | undefined;
      if (tail.length > 0 && looksLikeUnit(tail[0])) {
        unit = tail.shift();
      }

      return {
        itemKey: slugify(itemName),
        itemName,
        panelKey: inferPanelKey(itemName, examType),
        unit,
        reference: parseReference(tail.join(' '), 'numeric', String(value)),
        valueType: 'numeric',
        valueNumeric: value,
      };
    }

    const catMatch = row.text.match(CATEGORICAL_VOCAB);
    if (catMatch) {
      const idx = row.text.toLowerCase().indexOf(catMatch[0].toLowerCase());
      const itemName = row.text.slice(0, idx).replace(/[-:\s]+$/, '').trim();
      const valueText = row.text.slice(idx).trim();
      if (!itemName) return null;
      return {
        itemKey: slugify(itemName),
        itemName,
        panelKey: inferPanelKey(itemName, examType),
        reference: parseReference('', 'categorical', valueText),
        valueType: 'categorical',
        valueText,
      };
    }

    return null;
  }
}
