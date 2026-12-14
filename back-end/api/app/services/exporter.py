import io
from math import ceil
from xml.sax.saxutils import escape

import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


TITLES = ("UNIVERSITAS ISLAM RIAU", "FAKULTAS TEKNIK", "PROGRAM STUDI TEKNIK INFORMATIKA")
HEADERS = ("Hari", "Jam", "Jenis Pertemuan", "Matakuliah", "Kelas", "Ruangan", "Dosen")
GREEN = "1B6B3A"
DAYS = {day: index for index, day in enumerate(("Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"))}


def schedule_rows(items):
    for item in sorted(items, key=lambda row: (DAYS.get(row['hari'], 99), row['jam_mulai'], row['nama_kelas'])):
        yield (
            item['hari'], f"{item['jam_mulai'][:5]} - {item['jam_selesai'][:5]}",
            f"{item['tipe_pertemuan']} - {item['total_sks']} SKS",
            f"{item['kode_mk']} - {item['nama_mk']}", item['nama_kelas'],
            ' - '.join(filter(None, (item['kode_ruangan'], item.get('gedung')))), item['nama_dosen'],
        )


def export_schedule_to_excel(schedule_items):
    workbook = openpyxl.Workbook()
    sheet = workbook.active
    sheet.title = "Jadwal Keseluruhan"
    widths = (12, 19, 24, 49, 9, 36, 44)
    for col, width in enumerate(widths, 1):
        sheet.column_dimensions[openpyxl.utils.get_column_letter(col)].width = width
    for index, title in enumerate(TITLES, 1):
        sheet.merge_cells(start_row=index, start_column=1, end_row=index, end_column=len(HEADERS))
        cell = sheet.cell(index, 1, title)
        cell.font = Font(name="Calibri", color=GREEN, bold=True, size=16 if index == 1 else 12)
        cell.alignment = Alignment(horizontal="center")
        sheet.row_dimensions[index].height = 23

    sheet.append(HEADERS)
    for row in schedule_rows(schedule_items):
        sheet.append(row)
    for cells in sheet.iter_rows(min_row=4, max_col=len(HEADERS)):
        header = cells[0].row == 4
        lines = 1
        for cell, width in zip(cells, widths):
            cell.data_type = 's'
            cell.font = Font(name="Calibri", size=11, color="000000", bold=header)
            cell.alignment = Alignment(vertical="center", wrap_text=True)
            if header or cell.row % 2 == 0:
                cell.fill = PatternFill("solid", fgColor="E9EEEA" if header else "F6F8F6")
            lines = max(lines, ceil(len(cell.value) / max(1, width - 5)))
        sheet.row_dimensions[cells[0].row].height = max(22, lines * 16 + 4)
    sheet.freeze_panes = "A5"
    sheet.auto_filter.ref = f"A4:G{sheet.max_row}"
    buffer = io.BytesIO()
    workbook.save(buffer)
    buffer.seek(0)
    return buffer


def export_schedule_to_pdf(schedule_items):
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=landscape(A4), leftMargin=28, rightMargin=28, topMargin=28, bottomMargin=28)
    title = ParagraphStyle("University", fontName="Helvetica-Bold", fontSize=14, leading=18,
                           textColor=colors.HexColor(f"#{GREEN}"), alignment=1)
    body = ParagraphStyle("Schedule", fontName="Helvetica", fontSize=8, leading=11, textColor=colors.black)
    header = ParagraphStyle("Columns", parent=body, fontName="Helvetica-Bold")
    table = Table(
        [[Paragraph(text, header) for text in HEADERS]] +
        [[Paragraph(escape(str(text)), body) for text in row] for row in schedule_rows(schedule_items)],
        colWidths=[48, 77, 95, 190, 38, 133, 188], repeatRows=1,
    )
    table.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#E9EEEA")),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#C9D0CA")),
    ]))
    doc.build([Paragraph('<br/>'.join(TITLES), title), Spacer(1, 12), table])
    buffer.seek(0)
    return buffer