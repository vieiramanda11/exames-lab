# Blood Exams UI

App Next.js simples para acompanhar exames de sangue no tempo.

## Rodar local

1. Instale dependencias: yarn install
2. Rode o app: yarn dev
3. Abra http://localhost:3000

## Como alimentar com JSON

O app aceita dois formatos:

1. Array de relatorios
2. Objeto com campo reports (array)

Cada relatorio segue esta estrutura:

```json
{
	"id": "cbc-2026-01-11",
	"examType": "hemograma",
	"collectedAt": "2026-01-11",
	"reportedAt": "2026-01-12",
	"labName": "Laboratorio Alfa",
	"items": [
		{
			"itemKey": "hgb",
			"itemName": "Hemoglobina",
			"panelKey": "hemograma",
			"valueType": "numeric",
			"valueNumeric": 12.8,
			"unit": "g/dL",
			"reference": {
				"type": "range",
				"min": 12,
				"max": 16,
				"minInclusive": true,
				"maxInclusive": true
			}
		}
	]
}
```

Para valores categoricos:

```json
{
	"itemKey": "hiv",
	"itemName": "HIV",
	"panelKey": "sorologia",
	"valueType": "categorical",
	"valueText": "Negativo",
	"reference": {
		"type": "categorical",
		"expectedValues": ["Negativo", "Nao reagente"]
	}
}
```

## Fluxos de importacao na UI

1. Abrir arquivo JSON: selecione um arquivo local
2. Carregar /exams.json: usa o arquivo em public/exams.json
3. Colar JSON: cole no textarea e clique em Validar e importar
4. Resetar mock: volta para dados de exemplo iniciais

Os dados importados ficam salvos no localStorage do navegador.

## Arquivos de exemplo

1. public/example-exams.json: exemplo completo
2. public/exams.json: arquivo para voce editar e carregar rapido
