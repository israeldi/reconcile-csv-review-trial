#!/usr/bin/env python3
"""Regenerate fictional XLSX fixtures; requires Python openpyxl (tests do not).

The checked-in fixtures are used directly by Node tests. Regeneration need
not preserve ZIP timestamps; it preserves their meaningful table contents.
"""
from pathlib import Path
from openpyxl import Workbook

DEST = Path(__file__).resolve().parent / 'fixtures'
DEST.mkdir(exist_ok=True)

workbook=Workbook()
sheet=workbook.active;sheet.title='Data'
sheet.append(['Invoice number','Amount','Currency'])
sheet.append(['0001',20,'USD']);sheet.append(['0002',21.23,'USD'])
workbook.save(DEST/'simple.xlsx')

workbook=Workbook()
sheet=workbook.active;sheet.title='Invoices'
sheet.append(['December invoice register']);sheet.append([])
sheet.append([None,'Invoice number','Amount','Currency'])
sheet.append([None,'00123',920,'USD']);sheet.append([None,7,12.5,'USD'])
sheet['B5'].number_format='00000'
sheet.append([None,'INV-6','=10+2','USD'])
notes=workbook.create_sheet('Notes');notes['A1']='Fictional test only';notes.sheet_state='hidden'
workbook.save(DEST/'inconsistent-workbook.xlsx')

workbook=Workbook()
sheet=workbook.active;sheet.title='Invoices'
sheet['B1']='Fictional December register';sheet.merge_cells('B1:D1')
sheet.append([]);sheet.append([None,'Invoice number','Amount','Currency'])
sheet.append([None,'00123',920,'USD']);sheet.append([None,7,12.5,'USD'])
sheet['B5'].number_format='00000'
payments=workbook.create_sheet('Payments')
payments.append(['Invoice number','Amount','Currency'])
payments.append(['00123',900,'USD']);payments.append(['00007',12.5,'USD'])
workbook.save(DEST/'two-tables-happy.xlsx')

(DEST/'european-invoices.csv').write_text('Invoice number;Amount;Currency\nINV-001;1.234,56;EUR\nINV-002;20,00;EUR\n',encoding='utf-8')
(DEST/'european-payments.tsv').write_text('Invoice number\tAmount\tCurrency\nINV-001\t1.214,56\tEUR\nINV-002\t20,00\tEUR\n',encoding='utf-8')
