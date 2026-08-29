import {
  HttpException,
  Injectable,
  Logger,
  UnprocessableEntityException,
} from '@nestjs/common';
import PDFParser from 'pdf2json';
import { inflateRawSync, inflateSync } from 'zlib';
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

type ParseRowsResult = {
  rows: Row[];
  source: 'pdf2json' | 'pdf_parse' | 'flate_fallback' | 'plain_fallback';
  fallbackReason?: string;
};

const KNOWN_LABS = ['Sao Marcos', 'Hermes Pardini'];
const CATEGORICAL_VOCAB =
  /\b(nao reagente|reagente|nao detectado|detectado|negativo|positivo|ausente|presente|normal|indeterminado|inconclusivo|amarelo|castanho|limpido|turvo|claro|pastosa|amorfa|escass[oa]s?)\b/i;
const NON_ITEM_LINE =
  /(valores? de referencia|exame\s+resultado|laborator|responsavel tecnic|assinatura|crm|crfmg|crf-mg|crbm|cnes|cnpj|pagina|p[aá]gina|\(material|material\s*[-:]|\(m[eé]todo|metodo|m[eé]todo|resultado anterior|www\.|foiassinado|assinado (digitalmente|eletronicamente)|^responsavel\b|impress[aã]o|solicitante|data de nascimento|end\.|telefone|cep:|^por\b|\bem \d{2}\/\d{2}|para converter|implementing|race[- ]free|ckd|autenticacao|triado\(|liberado\(|confirmado\(|^nota\s*\d*\b|^fonte\b|\bru[ae]\b|\bavenida\b|\bav\.?\b|\bcomplemento\b|\bbairro\b|\bcliente\.*\s*:|\bdata\s+nasc\b|\blocal\s+coleta\b|\bped\.?\s*externo\b|\breg\.?\s*externo\b|\bpedido\.*\s*:|\bfl\.\s*\d+\b)/i;
const UNIT_LIKE = /^[%µμA-Za-z][%µμA-Za-z0-9/.,^-]*$/;
// This lab prints " A A " between the measured result and the reference range.
const RESULT_REF_DELIMITER = /\s+A\s+A\s+/;
// Item names that are actually reference-line / narrative fragments, not analytes.
const GENERIC_NAME_HEAD = new Set([
  'resultado',
  'resultados',
  'de',
  'a',
  'ate',
  'valor',
  'valores',
  'por',
  'para',
  'mulher',
  'mulheres',
  'homem',
  'homens',
  'adulto',
  'adultos',
  'crianca',
  'criancas',
  'gestantes',
  'pediatricos',
  'sangue',
  'menos',
  'acima',
  'abaixo',
  'superior',
  'superiores',
  'inferior',
  'inferiores',
  'apos',
  'recem',
  'primeiro',
  'segundo',
  'terceiro',
  'os',
  'rg',
  'cpf',
]);

function isGenericName(itemKey: string): boolean {
  if (!itemKey) return true;
  if (GENERIC_NAME_HEAD.has(itemKey.split('_')[0])) return true;
  // reference-sentence fragments ("colesterol_hdl_superior_a", "..._de", "..._a", "tanner")
  if (
    /(^|_)(inferior|superior|maior|menor|igual|entre|acima|abaixo)(_|$)/.test(
      itemKey,
    )
  ) {
    return true;
  }
  if (/_(de|a)$/.test(itemKey) || itemKey === 'tanner') return true;
  return false;
}

function stripAccents(text: string): string {
  return text
    .normalize('NFD')
    .replace(new RegExp('[\\u0300-\\u036f]', 'g'), '');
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
  private readonly logger = new Logger(HeuristicExtractor.name);

  async extract(file: Express.Multer.File): Promise<RawExtraction> {
    let parsed: ParseRowsResult;
    try {
      parsed = await this.parseRows(file.buffer);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw new UnprocessableEntityException(
        'Nao foi possivel ler o PDF (arquivo invalido ou corrompido). Tente a extracao por IA.',
      );
    }

    const { rows } = parsed;
    if (rows.length === 0) {
      this.logger.warn(
        `Heuristic parse produced zero rows | file=${file.originalname} source=${parsed.source} reason=${parsed.fallbackReason ?? 'n/a'}`,
      );
      throw new UnprocessableEntityException(
        'Nenhum texto encontrado no PDF (parece ser digitalizado). Use a extracao por IA.',
      );
    }

    const fullText = rows.map((r) => r.text).join('\n');
    const labName = this.detectLab(fullText);
    const { collectedAt, reportedAt } = this.detectDates(fullText);

    let reports = this.buildReports(rows, labName, collectedAt, reportedAt);
    const strictItems = reports.reduce((sum, r) => sum + r.items.length, 0);
    if (reports.length === 0 || reports.every((r) => r.items.length === 0)) {
      reports = this.buildSalvageReports(
        rows,
        labName,
        collectedAt,
        reportedAt,
      );
    }

    this.enrichMissingNumericReferences(reports, rows);

    const salvageItems = reports.reduce((sum, r) => sum + r.items.length, 0);
    if (reports.length === 0 || reports.every((r) => r.items.length === 0)) {
      const sample = rows
        .map((r) => r.text.trim())
        .filter(Boolean)
        .slice(0, 12)
        .join(' | ');
      this.logger.error(
        [
          'Heuristic extraction produced no items',
          `file=${file.originalname}`,
          `source=${parsed.source}`,
          `reason=${parsed.fallbackReason ?? 'n/a'}`,
          `rows=${rows.length}`,
          `strictItems=${strictItems}`,
          `salvageItems=${salvageItems}`,
          `lab=${labName}`,
          `collectedAt=${collectedAt}`,
          `sampleRows=${sample}`,
        ].join(' | '),
      );
      throw new UnprocessableEntityException(
        'Nao foi possivel extrair itens deste PDF por regras. Tente a extracao por IA.',
      );
    }

    this.logger.log(
      [
        'Heuristic extraction success',
        `file=${file.originalname}`,
        `source=${parsed.source}`,
        `reason=${parsed.fallbackReason ?? 'n/a'}`,
        `rows=${rows.length}`,
        `strictItems=${strictItems}`,
        `finalItems=${salvageItems}`,
        `reports=${reports.length}`,
      ].join(' | '),
    );

    return { reports: reports.filter((r) => r.items.length > 0) };
  }

  private enrichMissingNumericReferences(
    reports: ExamReportInput[],
    rows: Row[],
  ): void {
    const referenceByItemKey = this.indexNumericReferences(rows);
    if (referenceByItemKey.size === 0) {
      return;
    }

    for (const report of reports) {
      for (const item of report.items) {
        if (item.valueType !== 'numeric') {
          continue;
        }

        if (this.hasReferenceBounds(item.reference)) {
          continue;
        }

        const byKey = referenceByItemKey.get(item.itemKey);
        const byName = referenceByItemKey.get(slugify(item.itemName));
        const recovered = byKey ?? byName;

        if (recovered && this.hasReferenceBounds(recovered)) {
          item.reference = recovered;
        }
      }
    }
  }

  private hasReferenceBounds(
    reference: ExamItemInput['reference'],
  ): boolean {
    return (
      reference.type === 'range' &&
      (typeof reference.min === 'number' || typeof reference.max === 'number')
    );
  }

  private indexNumericReferences(
    rows: Row[],
  ): Map<string, ReturnType<typeof parseNumericReference>> {
    const references = new Map<
      string,
      ReturnType<typeof parseNumericReference>
    >();

    for (const row of rows) {
      const raw = row.text.trim();
      if (!raw) continue;

      const normalized = stripAccents(raw).toLowerCase();
      if (/^resultado[\s:]/.test(normalized)) continue;
      if (!/[\d]/.test(raw)) continue;
      if (
        !/(?:[\d.,]+\s*(?:a|ate|até|-|–)\s*[\d.,]+|inferior|menor que|<=|≤|superior|maior que|>=|≥|acima de|abaixo de|entre)/.test(
          normalized,
        )
      ) {
        continue;
      }

      const colonIndex = raw.indexOf(':');
      const firstNumberIndex = raw.search(/-?[\d.,]/);

      let namePart = '';
      let referenceText = '';

      if (colonIndex > 0) {
        namePart = raw.slice(0, colonIndex).trim();
        referenceText = raw.slice(colonIndex + 1).trim();
      } else if (firstNumberIndex > 0) {
        namePart = raw.slice(0, firstNumberIndex).trim();
        referenceText = raw.slice(firstNumberIndex).trim();
      }

      if (!namePart || !referenceText) continue;

      const cleanName = namePart
        .replace(
          /\b(adultos?|criancas?|homens?|mulheres?|gestantes?|idade|idades|anos?)\b.*$/i,
          '',
        )
        .replace(/[-:\s]+$/, '')
        .trim();

      if (!cleanName || /\d/.test(cleanName)) continue;

      const cleanNameNorm = stripAccents(cleanName).toLowerCase();
      if (NON_ITEM_LINE.test(cleanNameNorm)) continue;

      const key = slugify(cleanName);
      if (isGenericName(key)) continue;

      const parsed = parseNumericReference(referenceText);
      if (!this.hasReferenceBounds(parsed)) continue;

      if (!references.has(key)) {
        references.set(key, parsed);
      }
    }

    return references;
  }

  // --- pdf2json: buffer -> rows of positioned tokens -------------------------

  private async parseRows(buffer: Buffer): Promise<ParseRowsResult> {
    const primary = await this.parseRowsWithPdf2Json(buffer);
    if (primary.rows.length > 0) return primary;

    const textRows = await this.extractRowsWithPdfParse(buffer);
    if (textRows.length > 0) {
      return {
        rows: textRows,
        source: 'pdf_parse',
        fallbackReason: primary.fallbackReason,
      };
    }

    const flate = this.extractRowsFromFlateStreams(buffer);
    return {
      rows: flate.rows,
      source: flate.usedPlainFallback ? 'plain_fallback' : 'flate_fallback',
      fallbackReason: `${primary.fallbackReason ?? 'pdf2json_unknown'}+pdf_parse_empty`,
    };
  }

  private parseRowsWithPdf2Json(buffer: Buffer): Promise<ParseRowsResult> {
    return new Promise((resolve) => {
      const parser = new PDFParser();
      parser.on('pdfParser_dataError', () =>
        resolve({
          rows: [],
          source: 'pdf2json',
          fallbackReason: 'pdf2json_data_error',
        }),
      );
      parser.on('pdfParser_dataReady', (data: unknown) => {
        try {
          const rows = this.reconstructRows(data);
          resolve(
            rows.length > 0
              ? { rows, source: 'pdf2json' }
              : {
                  rows: [],
                  source: 'pdf2json',
                  fallbackReason: 'pdf2json_empty_rows',
                },
          );
        } catch {
          resolve({
            rows: [],
            source: 'pdf2json',
            fallbackReason: 'pdf2json_reconstruct_error',
          });
        }
      });
      try {
        parser.parseBuffer(buffer);
      } catch {
        resolve({
          rows: [],
          source: 'pdf2json',
          fallbackReason: 'pdf2json_parseBuffer_throw',
        });
      }
    });
  }

  private async extractRowsWithPdfParse(buffer: Buffer): Promise<Row[]> {
    try {
      const mod = (await import('pdf-parse')) as unknown as {
        default?: (buf: Buffer) => Promise<{ text?: string }>;
      };
      const parseFn = mod.default;
      if (!parseFn) return [];

      const parsed = await parseFn(buffer);
      const text = (parsed?.text ?? '').replace(/\u0000/g, '');
      if (!text.trim()) return [];

      const lines = text
        .split(/\r?\n/)
        .map((line) => line.replace(/\s+/g, ' ').trim())
        .filter((line) => this.isUsefulFallbackLine(line));

      const merged = this.mergeDetachedReferenceLines(lines);
      const deduped = Array.from(new Set(merged));
      return deduped.map((line, index) => ({
        y: index,
        tokens: line
          .split(/\s+/)
          .map((token, tokenIndex) => ({ x: tokenIndex, text: token })),
        text: line,
      }));
    } catch {
      return [];
    }
  }

  private extractRowsFromFlateStreams(buffer: Buffer): {
    rows: Row[];
    usedPlainFallback: boolean;
  } {
    const binary = buffer.toString('latin1');
    const lines: string[] = [];
    let usedPlainFallback = false;

    let cursor = 0;
    while (cursor < binary.length) {
      const streamTag = binary.indexOf('stream', cursor);
      if (streamTag === -1) break;

      let start = streamTag + 'stream'.length;
      if (binary[start] === '\r' && binary[start + 1] === '\n') start += 2;
      else if (binary[start] === '\n' || binary[start] === '\r') start += 1;

      const endTag = binary.indexOf('endstream', start);
      if (endTag === -1) break;

      const streamBytes = buffer.subarray(start, endTag);
      const inflated = this.tryInflate(streamBytes);
      if (inflated) {
        lines.push(...this.extractPdfTextLines(inflated.toString('latin1')));
      }

      cursor = endTag + 'endstream'.length;
    }

    // Last-resort: some PDFs keep useful plain text outside compressed streams.
    if (lines.length === 0) {
      usedPlainFallback = true;
      lines.push(...this.extractPlainLines(binary));
    }

    const deduped = Array.from(
      new Set(
        lines.map((line) => line.trim()).filter((line) => line.length >= 3),
      ),
    );

    const rows = deduped.map((text, index) => ({
      y: index,
      tokens: text
        .split(/\s+/)
        .map((token, tokenIndex) => ({ x: tokenIndex, text: token })),
      text,
    }));

    return { rows, usedPlainFallback };
  }

  private tryInflate(bytes: Buffer): Buffer | null {
    try {
      return inflateSync(bytes);
    } catch {
      try {
        return inflateRawSync(bytes);
      } catch {
        return null;
      }
    }
  }

  private extractPdfTextLines(content: string): string[] {
    const lines: string[] = [];
    const blocks = content.match(/BT[\s\S]*?ET/g) ?? [];

    for (const block of blocks) {
      const opRegex = /(\[(?:[\s\S]*?)\]\s*TJ|\((?:\\.|[^\\)])*\)\s*Tj)/g;
      const ops = block.match(opRegex) ?? [];

      for (const op of ops) {
        if (/\)\s*Tj$/.test(op)) {
          const literal = op.match(/\((?:\\.|[^\\)])*\)\s*Tj$/)?.[0] ?? '';
          const line = this.decodePdfLiteral(
            literal.replace(/\s*Tj$/, '').trim(),
          );
          if (this.isUsefulFallbackLine(line)) lines.push(line);
          continue;
        }

        const arrayBody = op.match(/^\[(.*)\]\s*TJ$/s)?.[1] ?? '';
        const literals = arrayBody.match(/\((?:\\.|[^\\)])*\)/g) ?? [];
        const line = literals
          .map((lit) => this.decodePdfLiteral(lit))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (this.isUsefulFallbackLine(line)) lines.push(line);
      }
    }

    return lines;
  }

  private decodePdfLiteral(literal: string): string {
    let body = literal;
    if (body.startsWith('(') && body.endsWith(')')) body = body.slice(1, -1);
    body = body
      .replace(/\\\(/g, '(')
      .replace(/\\\)/g, ')')
      .replace(/\\\\/g, '\\')
      .replace(/\\r/g, ' ')
      .replace(/\\n/g, ' ')
      .replace(/\\t/g, ' ')
      .replace(/\\b/g, ' ')
      .replace(/\\f/g, ' ')
      .replace(/\\([0-7]{1,3})/g, (_, octal: string) =>
        String.fromCharCode(parseInt(octal, 8)),
      );
    return demojibake(body).replace(/\s+/g, ' ').trim();
  }

  private extractPlainLines(binary: string): string[] {
    const printable = binary
      .replace(/[^\x09\x0a\x0d\x20-\x7e\x80-\xff]/g, '\n')
      .split(/\r?\n/)
      .map((line) => line.trim());
    return printable.filter((line) => this.isUsefulFallbackLine(line));
  }

  private isUsefulFallbackLine(line: string): boolean {
    if (!line || line.length < 3) return false;
    // pdf-parse splits some table columns into consecutive lines. Preserve a
    // numeric reference such as "3,80 a 5,80 /mm³" so it can be reattached to
    // the measured-value line immediately above it.
    if (!/[A-Za-zÀ-ÿ]/.test(line) && !this.isDetachedReferenceLine(line))
      return false;
    return !/^(obj|endobj|stream|endstream|xref|trailer|startxref|\/|<<|>>|R\b)/i.test(
      line,
    );
  }

  private isDetachedReferenceLine(line: string): boolean {
    const normalized = stripAccents(line).toLowerCase().trim();
    return /^-?[\d.,]+\s*(?:a|ate|-|–)\s*-?[\d.,]+(?:\s|$)/.test(normalized);
  }

  private mergeDetachedReferenceLines(lines: string[]): string[] {
    const merged: string[] = [];

    for (const line of lines) {
      if (this.isDetachedReferenceLine(line) && merged.length > 0) {
        const previous = merged[merged.length - 1];
        // Results have both a label/unit and a number. This guard avoids
        // attaching age/reference ranges to headings or narrative paragraphs.
        if (/[A-Za-zÀ-ÿ%µμ]/.test(previous) && /\d/.test(previous)) {
          merged[merged.length - 1] = `${previous} ${line}`;
          continue;
        }
      }
      merged.push(line);
    }

    return merged;
  }

  private reconstructRows(data: unknown): Row[] {
    const pages = (data as { Pages?: unknown[] }).Pages ?? [];
    const rows: Row[] = [];

    for (const page of pages) {
      const texts = (page as { Texts?: unknown[] }).Texts ?? [];
      const byLine = new Map<number, Token[]>();

      for (const t of texts) {
        const item = t as { x: number; y: number; R?: { T: string }[] };
        const text = demojibake(
          (item.R ?? []).map((r) => safeDecode(r.T)).join(''),
        )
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

  private detectDates(text: string): {
    collectedAt: string;
    reportedAt?: string;
  } {
    const normalized = stripAccents(text).toLowerCase();
    const nearColeta = normalized.match(
      /(?:data da coleta|coleta|cadastro|admissao)[^0-9]{0,20}(\d{2})\/(\d{2})\/(\d{4})/,
    );
    const nearEmission = normalized.match(
      /(?:emissao|emissao do laudo|liberado)[^0-9]{0,20}(\d{2})\/(\d{2})\/(\d{4})/,
    );
    const all = [...normalized.matchAll(/(\d{2})\/(\d{2})\/(\d{4})/g)];
    const iso = (m: RegExpMatchArray) => `${m[3]}-${m[2]}-${m[1]}`;

    const firstNonBirthDate = all.find((m) => {
      const idx = m.index ?? 0;
      const ctx = normalized.slice(Math.max(0, idx - 30), idx);
      return !/data\s*nasc/.test(ctx);
    });

    const collectedAt = nearColeta
      ? iso(nearColeta)
      : firstNonBirthDate
        ? iso(firstNonBirthDate)
        : new Date().toISOString().slice(0, 10);

    const reportedAt = nearEmission ? iso(nearEmission) : undefined;
    return { collectedAt, reportedAt };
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
      else if (/serie vermelha|contagem de plaquetas/.test(t))
        whiteSeries = false;

      if (/^fontes/.test(t)) {
        skipping = true;
        continue;
      }
      if (skipping) continue;

      if (/^resultados? anteriores?\b/.test(t)) {
        i = this.skipHistoricalBlock(rows, i);
        continue;
      }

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

  private buildSalvageReports(
    rows: Row[],
    labName: string,
    collectedAt: string,
    reportedAt: string | undefined,
  ): ExamReportInput[] {
    const buckets = new Map<string, ExamItemInput[]>();
    let currentType = FALLBACK_EXAM_TYPE;
    let currentAnalyte: string | null = null;

    const push = (examType: string, item: ExamItemInput | null) => {
      if (!item || isGenericName(item.itemKey)) return;
      const list = buckets.get(examType) ?? [];
      if (!list.some((e) => e.itemKey === item.itemKey)) {
        list.push(item);
        buckets.set(examType, list);
      }
    };

    for (let i = 0; i < rows.length; i++) {
      const line = rows[i].text.trim();
      if (!line) continue;
      const t = stripAccents(line).toLowerCase();

      const inferredHeader = inferExamType(line);
      if (inferredHeader !== FALLBACK_EXAM_TYPE) currentType = inferredHeader;

      const maybeTitle = this.extractPotentialTitle(line);
      if (maybeTitle) currentAnalyte = maybeTitle;

      const looseItem = this.parseLooseLine(
        line,
        rows,
        i,
        currentAnalyte,
        currentType,
      );
      if (looseItem) {
        const targetType = inferExamType(looseItem.itemName);
        push(
          targetType === FALLBACK_EXAM_TYPE ? currentType : targetType,
          looseItem,
        );
      }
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

  private extractPotentialTitle(line: string): string | null {
    const head = line
      .split(/m[eé]todo\s*:/i)[0]
      .split(/valor\(es\)\s+de\s+refer[eê]ncia/i)[0]
      .trim();
    if (!head) return null;
    const t = stripAccents(head).toLowerCase();
    if (NON_ITEM_LINE.test(t)) return null;
    if (/^resultado\b/.test(t)) return null;
    if (!/[A-Za-zÀ-ÿ]/.test(head)) return null;
    if (/\d/.test(head)) return null;
    return head.replace(/[-:\s]+$/, '').trim();
  }

  private parseLooseLine(
    line: string,
    rows: Row[],
    index: number,
    currentAnalyte: string | null,
    examType: string,
  ): ExamItemInput | null {
    const normalized = stripAccents(line).toLowerCase();
    if (NON_ITEM_LINE.test(normalized)) return null;

    // Name: value unit [ref]
    const colonNumeric = line.match(
      /^\s*([A-Za-zÀ-ÿ0-9*._\-\s\/()]+?)\s*:\s*([\d.,]+)\s*([^\s]+)?\s*(.*)$/,
    );
    if (colonNumeric) {
      const itemName = colonNumeric[1].replace(/\*+$/, '').trim();
      const value = parseBrazilianNumber(colonNumeric[2]);
      if (value !== null && itemName.length > 1) {
        return {
          itemKey: slugify(itemName),
          itemName,
          panelKey: inferPanelKey(itemName, examType),
          unit: colonNumeric[3] || undefined,
          reference: parseNumericReference(colonNumeric[4] || ''),
          valueType: 'numeric',
          valueNumeric: value,
        };
      }
    }

    // Resultado: value unit [ref]
    if (/^resultado\s*:/.test(normalized)) {
      const analyte = currentAnalyte ?? this.inferNarrativeAnalyte(rows, index);
      if (!analyte) return null;
      const body = line.replace(/^\s*resultado\s*:\s*/i, '').trim();

      const inline = body.match(/^([^:]{3,}?)\s*:\s*(.+)$/);
      const name = inline ? inline[1].trim() : analyte;
      const valuePart = inline ? inline[2].trim() : body;

      const num = valuePart.match(/^([\d.,]+)\s*([^\s]+)?\s*(.*)$/);
      if (num) {
        const value = parseBrazilianNumber(num[1]);
        if (value !== null) {
          return {
            itemKey: slugify(name),
            itemName: name,
            panelKey: inferPanelKey(name, examType),
            unit: num[2] || undefined,
            reference: parseNumericReference(num[3] || ''),
            valueType: 'numeric',
            valueNumeric: value,
          };
        }
      }

      const cat = valuePart.match(CATEGORICAL_VOCAB);
      if (cat) {
        return {
          itemKey: slugify(name),
          itemName: name,
          panelKey: inferPanelKey(name, examType),
          reference: parseReference('', 'categorical', valuePart),
          valueType: 'categorical',
          valueText: valuePart,
        };
      }
    }

    // Name value unit ref  (e.g. Hemoglobina 12,9 g/dL 12,5 a 16,5)
    const inlineNumeric = line.match(
      /^\s*([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9.\-\s/()]{2,}?)\s+([\d.,]+)\s*([^\s]+)?\s+([\d.,]+\s*(?:a|ate|até|-)\s*[\d.,]+.*)$/i,
    );
    if (inlineNumeric) {
      const itemName = inlineNumeric[1].trim();
      const value = parseBrazilianNumber(inlineNumeric[2]);
      if (value !== null) {
        return {
          itemKey: slugify(itemName),
          itemName,
          panelKey: inferPanelKey(itemName, examType),
          unit: inlineNumeric[3] || undefined,
          reference: parseNumericReference(inlineNumeric[4]),
          valueType: 'numeric',
          valueNumeric: value,
        };
      }
    }

    return null;
  }

  private skipHistoricalBlock(rows: Row[], start: number): number {
    let endIndex = start;
    for (let j = start + 1; j < Math.min(start + 16, rows.length); j++) {
      const row = rows[j];
      const t = stripAccents(row.text).toLowerCase();
      if (!row.text.trim()) {
        endIndex = j;
        continue;
      }
      if (/^resultados? anteriores?\b/.test(t)) {
        endIndex = j;
        continue;
      }
      if (
        /^_{3,}|^-{3,}/.test(t) ||
        this.asSectionHeader(row) ||
        this.isTitleLine(row)
      ) {
        return j - 1;
      }
      if (/^(nota|notas|material|metodo|m[eé]todo|estelaudo|por\b)/.test(t)) {
        return j - 1;
      }
      endIndex = j;
    }
    return endIndex;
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
    if (
      /^(resultado|valor|material|metodo|data|coleta|obs|serie|hora|nome|sexo|impress)/.test(
        t,
      )
    ) {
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
    const inferred = analyte ?? this.inferNarrativeAnalyte(rows, index);
    if (!inferred) return null;
    const body = row.text
      .replace(/^\s*resultado\s*:?\s*/i, '')
      .replace(/\(%[A-Z0-9_]+\)\.?$/i, '')
      .trim();
    if (!body) return null;

    let resolvedAnalyte = inferred;
    let valueBody = body;

    // Some narrative rows carry a sub-analyte name in the same line, e.g.
    // "RESULTADO: COLESTEROL TOTAL : 145 mg/dL".
    const inlineAnalyte = body.match(/^([^:]{3,}?)\s*:\s*(.+)$/);
    if (inlineAnalyte && /[A-Za-zÀ-ÿ]/.test(inlineAnalyte[1])) {
      resolvedAnalyte = inlineAnalyte[1].trim();
      valueBody = inlineAnalyte[2].trim();
    }

    const refLines = this.collectReferenceLines(rows, index);

    const itemKey = slugify(resolvedAnalyte);
    const panelKey = inferPanelKey(resolvedAnalyte, examType);
    const parts = valueBody.split(/\s+/);
    const first = splitValueUnit(parts[0]);

    if (first.value !== null) {
      let unit = first.unit;
      let referenceStart = 1;
      if (!unit && parts[1] && looksLikeUnit(parts[1])) {
        unit = parts[1];
        referenceStart = 2;
      }
      const inlineReference = parts.slice(referenceStart).join(' ');
      const refText =
        inlineReference ||
        this.pickBestReferenceLine(refLines, resolvedAnalyte);
      return {
        itemKey,
        itemName: resolvedAnalyte,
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
      itemName: resolvedAnalyte,
      panelKey,
      reference: parseReference(
        this.pickBestReferenceLine(refLines, resolvedAnalyte),
        'categorical',
        valueBody,
      ),
      valueType: 'categorical',
      valueText: valueBody,
    };
  }

  private inferNarrativeAnalyte(rows: Row[], index: number): string | null {
    for (let i = index - 1; i >= Math.max(0, index - 6); i--) {
      const raw = rows[i].text.trim();
      if (!raw) continue;
      const t = stripAccents(raw).toLowerCase();
      if (
        /^valor|^resultado|^autenticacao|^triado|^liberado|^confirmado|^nota\b|^fonte\b/.test(
          t,
        )
      ) {
        continue;
      }

      const beforeMethod = raw.split(/m[eé]todo\s*:/i)[0].trim();
      const candidate = beforeMethod || raw;
      if (!candidate) continue;
      if (/\d/.test(candidate)) continue;
      if (NON_ITEM_LINE.test(stripAccents(candidate).toLowerCase())) continue;
      if (!/[A-Za-zÀ-ÿ]/.test(candidate)) continue;
      return candidate.replace(/[-:\s]+$/, '').trim();
    }
    return null;
  }

  private collectReferenceLines(rows: Row[], index: number): string[] {
    const lines: string[] = [];
    const refHeader =
      /\b(?:valores?\s+de\s+refer[eê]ncias?|valor\s+de\s+refer[eê]ncia|valores?\s+referenciais)\b/i;
    // Sao Marcos commonly prints the reference header immediately before the
    // result and the actual ranges immediately after it.
    let started = false;
    for (let j = Math.max(0, index - 3); j < index; j++) {
      if (refHeader.test(rows[j].text)) {
        started = true;
        break;
      }
    }

    for (let j = index + 1; j < Math.min(index + 25, rows.length); j++) {
      const raw = rows[j].text.trim();
      if (!raw) continue;
      const t = stripAccents(raw).toLowerCase();

      if (/^resultado[\s:]/.test(t)) break;
      if (started && this.asSectionHeader(rows[j])) break;
      if (started && this.isTitleLine(rows[j])) break;
      if (
        started &&
        /^(estelaudo|resultado impresso|cnes:|os valores dos testes|end\.|responsavel|telefone|cnpj|crm|por\b|_{3,})/.test(
          t,
        )
      ) {
        break;
      }

      if (!started) {
        if (!refHeader.test(raw)) continue;
        started = true;
        const inline = raw
          .replace(/^.*?refer[eê]ncias?\s*:?/i, '')
          .replace(/^.*?referenciais\s*:?/i, '')
          .trim();
        if (inline) lines.push(inline);
        continue;
      }

      if (refHeader.test(raw) || /^(nota|notas)\b/i.test(t)) break;
      lines.push(raw);
      if (lines.length >= 12) break;
    }

    return lines;
  }

  private pickBestReferenceLine(lines: string[], itemName: string): string {
    if (lines.length === 0) return '';

    const numLine = (line: string) => /-?[\d.,]+/.test(line);
    const candidates = lines.filter(numLine);
    if (candidates.length === 0) return lines.join(' ');

    const itemTokens = stripAccents(itemName)
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((token) => token.length >= 3);

    const score = (line: string) => {
      const n = stripAccents(line).toLowerCase();
      let points = 0;
      for (const token of itemTokens) {
        if (n.includes(token)) points += 2;
      }
      if (
        /(adult|homens?|mulheres?|geral|populacao geral|com ou sem jejum)/.test(
          n,
        )
      ) {
        points += 1;
      }
      return points;
    };

    const ranked = [...candidates].sort((a, b) => score(b) - score(a));
    return ranked[0];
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
      const v = body.match(
        /^(direta|indireta|total)\s*:?\s*([\d.,]+)\s*(\S+)?/i,
      );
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
          reference: refs[sub]
            ? parseNumericReference(refs[sub])
            : { type: 'range' },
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
            min:
              parseBrazilianNumber(ranges[ranges.length - 1][1]) ?? undefined,
            minInclusive: true,
            max:
              parseBrazilianNumber(ranges[ranges.length - 1][2]) ?? undefined,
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
        (t) =>
          !isNumericToken(t) &&
          UNIT_LIKE.test(t) &&
          splitValueUnit(t).value === null,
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

    if (valueIndex === 0) {
      const m = row.text.match(
        /^\s*([\d.,]+)\s+([^\s]+)\s+([A-Za-zÀ-ÿ0-9.\-\s]+?)\s+([\d.,]+\s*(?:a|ate|até|-)\s*[\d.,]+.*)$/i,
      );
      if (m) {
        const value = parseBrazilianNumber(m[1]);
        if (value !== null) {
          return {
            itemKey: slugify(m[3].trim()),
            itemName: m[3].trim(),
            panelKey: inferPanelKey(m[3].trim(), examType),
            unit: m[2],
            reference: parseNumericReference(m[4]),
            valueType: 'numeric',
            valueNumeric: value,
          };
        }
      }
    }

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
      const itemName = row.text
        .slice(0, idx)
        .replace(/[-:\s]+$/, '')
        .trim();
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
