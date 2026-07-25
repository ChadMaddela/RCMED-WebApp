"""
Report file generation
=======================
Renders a RoadDamage queryset into CSV / Excel / PDF bytes for the Reports
page. Kept separate from views.py since this is document-layout logic, not
request handling -- ReportViewSet.create() calls into this module and
uploads whatever bytes come back.
"""

import csv
import io
from datetime import datetime

COLUMNS = [
    'ID', 'Damage Type', 'Severity', 'Road Name', 'KM Post',
    'Latitude', 'Longitude', 'Reported Date', 'Reported By', 'Repaired',
]

# Relative widths for the PDF/Excel table columns, sums to 1.0 -- multiplied
# by the usable page width so the table always spans the full page/sheet
# rather than leaving dead space on the right.
COLUMN_WIDTH_WEIGHTS = [0.05, 0.12, 0.08, 0.18, 0.07, 0.09, 0.09, 0.13, 0.12, 0.07]


def _row_values(damage):
    return [
        damage.id,
        damage.get_damage_type_display(),
        damage.get_severity_display(),
        damage.road_name,
        float(damage.km_post),
        float(damage.latitude),
        float(damage.longitude),
        damage.reported_date.strftime('%Y-%m-%d %H:%M'),
        damage.reported_by.full_name if damage.reported_by else 'System AI Worker Node',
        'Yes' if damage.is_repaired else 'No',
    ]


def generate_csv(damages) -> bytes:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(COLUMNS)
    for damage in damages:
        writer.writerow(_row_values(damage))
    return buf.getvalue().encode('utf-8')


def generate_excel(damages, title) -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Font, Alignment, PatternFill
    from openpyxl.worksheet.properties import PageSetupProperties
    from openpyxl.utils import get_column_letter

    wb = Workbook()
    ws = wb.active
    ws.title = 'Road Damage Report'

    ws.append([title])
    ws.append([f"Generated: {datetime.now().strftime('%Y-%m-%d %H:%M')}"])
    ws.append([])
    header_row_idx = 4
    ws.append(COLUMNS)

    header_font = Font(bold=True, color='FFFFFF')
    header_fill = PatternFill(start_color='7A0010', end_color='7A0010', fill_type='solid')
    for cell in ws[header_row_idx]:
        cell.font = header_font
        cell.fill = header_fill
        cell.alignment = Alignment(horizontal='center')

    for damage in damages:
        ws.append(_row_values(damage))

    # Distribute column widths by the same proportional weights as the PDF
    # (an 8.5x11 landscape sheet at ~11 chars/inch is ~90 chars wide) so the
    # table fills the printable width instead of leaving columns cramped.
    total_chars = 90
    for idx, weight in enumerate(COLUMN_WIDTH_WEIGHTS, start=1):
        ws.column_dimensions[get_column_letter(idx)].width = max(total_chars * weight, 8)

    ws.page_setup.orientation = 'landscape'
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr = PageSetupProperties(fitToPage=True)
    ws.print_options.horizontalCentered = True

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def generate_pdf(damages, title, filters_summary) -> bytes:
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import landscape, letter
    from reportlab.lib.units import inch
    from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer
    from reportlab.lib.styles import getSampleStyleSheet

    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf, pagesize=landscape(letter),
        topMargin=0.5 * inch, bottomMargin=0.5 * inch,
        leftMargin=0.4 * inch, rightMargin=0.4 * inch,
    )
    styles = getSampleStyleSheet()

    elements = [
        Paragraph(title, styles['Title']),
        Paragraph(f"Generated: {datetime.now().strftime('%Y-%m-%d %H:%M')}", styles['Normal']),
        Paragraph(f"Filters: {filters_summary}", styles['Normal']),
    ]

    severe = sum(1 for d in damages if d.severity == 'severe')
    moderate = sum(1 for d in damages if d.severity == 'moderate')
    minor = sum(1 for d in damages if d.severity == 'minor')
    elements.append(Spacer(1, 0.15 * inch))
    elements.append(Paragraph(
        f"Total records: {len(damages)} | Severe: {severe} | Moderate: {moderate} | Minor: {minor}",
        styles['Normal']
    ))
    elements.append(Spacer(1, 0.2 * inch))

    data = [COLUMNS] + [[str(v) for v in _row_values(d)] for d in damages]
    usable_width = doc.width  # page width minus left/right margins
    col_widths = [usable_width * w for w in COLUMN_WIDTH_WEIGHTS]
    table = Table(data, colWidths=col_widths, repeatRows=1)
    table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#7a0010')),
        ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
        ('FONTSIZE', (0, 0), (-1, -1), 7),
        ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor('#e2e8f0')),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#f8fafc')]),
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
    ]))
    elements.append(table)

    doc.build(elements)
    return buf.getvalue()
