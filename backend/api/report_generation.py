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


SEVERITY_COLORS = {
    'Severe': '#dc2626',
    'Moderate': '#d97706',
    'Minor': '#16a34a',
}


def _damage_type_breakdown(damages):
    """Ordered {display label: count} across the exact records in this report."""
    counts = {}
    for d in damages:
        label = d.get_damage_type_display()
        counts[label] = counts.get(label, 0) + 1
    return counts


def _build_bar_chart(labels, values, width, height, bar_color='#7a0010'):
    from reportlab.graphics.shapes import Drawing
    from reportlab.graphics.charts.barcharts import VerticalBarChart
    from reportlab.lib import colors

    drawing = Drawing(width, height)
    chart = VerticalBarChart()
    chart.x = 35
    chart.y = 40
    chart.width = width - 55
    chart.height = height - 60
    chart.data = [tuple(values)]
    chart.categoryAxis.categoryNames = labels
    chart.categoryAxis.labels.fontSize = 7
    chart.categoryAxis.labels.angle = 15
    chart.categoryAxis.labels.dy = -10
    chart.valueAxis.valueMin = 0
    chart.valueAxis.valueMax = max(values) + 1 if values else 1
    chart.valueAxis.labels.fontSize = 7
    chart.bars[0].fillColor = colors.HexColor(bar_color)
    chart.barWidth = 12
    drawing.add(chart)
    return drawing


def _build_pie_chart(labels, values, hex_colors, width, height):
    from reportlab.graphics.shapes import Drawing
    from reportlab.graphics.charts.piecharts import Pie
    from reportlab.graphics.charts.legends import Legend
    from reportlab.lib import colors

    drawing = Drawing(width, height)
    pie = Pie()
    pie.x = 20
    pie.y = height / 2 - 65
    pie.width = 130
    pie.height = 130
    pie.data = values
    pie.labels = None
    pie.simpleLabels = 0
    for i, hex_color in enumerate(hex_colors):
        pie.slices[i].fillColor = colors.HexColor(hex_color)
        pie.slices[i].strokeColor = colors.white
        pie.slices[i].strokeWidth = 1.5

    legend = Legend()
    legend.x = 195
    legend.y = height / 2 + 30
    legend.dx = 8
    legend.dy = 8
    legend.fontSize = 9
    legend.columnMaximum = 5
    legend.colorNamePairs = [
        (colors.HexColor(c), f"{l}  ({v})") for l, v, c in zip(labels, values, hex_colors)
    ]
    drawing.add(pie)
    drawing.add(legend)
    return drawing


def generate_pdf(damages, title, filter_parts) -> bytes:
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import landscape, letter
    from reportlab.lib.units import inch
    from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer, PageBreak, KeepTogether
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
    ]

    # Filter summary box -- no "Filters" label. Left column stacks Projects
    # then Damage Types; right column ("across" from it) stacks Severity
    # then the Date range. Dimensions with no filter applied are skipped
    # rather than shown blank.
    left_lines = []
    if filter_parts.get('projects'):
        left_lines.append(f"<b>Projects:</b> {filter_parts['projects']}")
    if filter_parts.get('damage_types'):
        left_lines.append(f"<b>Damage Types:</b> {filter_parts['damage_types']}")

    right_lines = []
    if filter_parts.get('severities'):
        right_lines.append(f"<b>Severity:</b> {filter_parts['severities']}")
    if filter_parts.get('date_range'):
        right_lines.append(f"<b>Date:</b> {filter_parts['date_range']}")

    if left_lines or right_lines:
        left_para = Paragraph('<br/>'.join(left_lines), styles['Normal']) if left_lines else Paragraph('', styles['Normal'])
        right_para = Paragraph('<br/>'.join(right_lines), styles['Normal']) if right_lines else Paragraph('', styles['Normal'])
        summary_box = Table([[left_para, right_para]], colWidths=[doc.width * 0.55, doc.width * 0.45])
        summary_box.setStyle(TableStyle([
            ('VALIGN', (0, 0), (-1, -1), 'TOP'),
            ('LEFTPADDING', (0, 0), (-1, -1), 0),
            ('RIGHTPADDING', (0, 0), (-1, -1), 0),
            ('TOPPADDING', (0, 0), (-1, -1), 6),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 0),
        ]))
        elements.append(summary_box)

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

    # --- Analytics page: same visual language as the app's AI Detections
    # tab (a damage-type table next to a bar chart, plus a severity
    # breakdown and summary cards), but scoped to only the records that
    # made it into this specific report rather than the whole database. ---
    elements.append(PageBreak())
    elements.append(Paragraph("Report Analytics", styles['Title']))
    elements.append(Paragraph(
        "Visual breakdown of the records included in this report.", styles['Normal']
    ))
    elements.append(Spacer(1, 0.2 * inch))

    if not damages:
        elements.append(Paragraph("No records matched the selected filters.", styles['Normal']))
    else:
        type_counts = _damage_type_breakdown(damages)
        type_labels = list(type_counts.keys())
        type_values = list(type_counts.values())

        type_table_data = [['Damage Type', 'Occurrences']] + [[k, str(v)] for k, v in type_counts.items()]
        type_table = Table(type_table_data, colWidths=[doc.width * 0.28, doc.width * 0.12])
        type_table.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#7a0010')),
            ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
            ('FONTSIZE', (0, 0), (-1, -1), 8),
            ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor('#e2e8f0')),
            ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#f8fafc')]),
            ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
        ]))
        bar_chart = _build_bar_chart(type_labels, type_values, width=doc.width * 0.56, height=190)

        distribution_row = Table(
            [[type_table, bar_chart]],
            colWidths=[doc.width * 0.42, doc.width * 0.58],
        )
        distribution_row.setStyle(TableStyle([
            ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
            ('LEFTPADDING', (0, 0), (-1, -1), 0),
            ('RIGHTPADDING', (0, 0), (-1, -1), 0),
        ]))
        elements.append(KeepTogether([
            Paragraph("Damage Type Distribution", styles['Heading2']),
            distribution_row,
        ]))
        elements.append(Spacer(1, 0.15 * inch))

        severity_rows = [(l, v) for l, v in [('Severe', severe), ('Moderate', moderate), ('Minor', minor)] if v > 0]
        if severity_rows:
            sev_labels = [r[0] for r in severity_rows]
            sev_values = [r[1] for r in severity_rows]
            sev_colors = [SEVERITY_COLORS[l] for l in sev_labels]
            elements.append(KeepTogether([
                Paragraph("Severity Breakdown", styles['Heading2']),
                _build_pie_chart(sev_labels, sev_values, sev_colors, width=doc.width, height=160),
            ]))
            elements.append(Spacer(1, 0.15 * inch))

        summary_table = Table(
            [['Total Records', 'Severe', 'Moderate', 'Minor'], [str(len(damages)), str(severe), str(moderate), str(minor)]],
            colWidths=[doc.width * 0.25] * 4,
        )
        summary_table.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#f1f5f9')),
            ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
            ('FONTSIZE', (0, 0), (-1, -1), 9),
            ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
            ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor('#e2e8f0')),
            ('TOPPADDING', (0, 0), (-1, -1), 8),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 8),
        ]))
        elements.append(KeepTogether([
            Paragraph("Summary", styles['Heading2']),
            summary_table,
        ]))

    doc.build(elements)
    return buf.getvalue()
