# Makes the test files for the document checker: sample.docx, plain.docx and sample.pptx.
# They are written with python-docx and python-pptx, so they are real files of the kind Word and PowerPoint read,
# and they carry accessibility problems on purpose. Run: python3 test/fixtures/make-docs.py
import io, os, sys
from PIL import Image, ImageDraw
from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, RGBColor
from pptx import Presentation
from pptx.util import Inches as PI, Pt

here = os.path.dirname(os.path.abspath(__file__))

def chart_png():
    im = Image.new('RGB', (240, 140), 'white'); d = ImageDraw.Draw(im)
    for i, hgt in enumerate([40, 75, 110, 60]):
        d.rectangle([30 + i * 50, 125 - hgt, 60 + i * 50, 125], fill=(30, 90, 160))
    d.line([20, 125, 230, 125], fill='black', width=2)
    b = io.BytesIO(); im.save(b, 'PNG'); b.seek(0); return b

LOREM = 'The course covers how computers keep information safe. Each week has a reading, a lab and a short quiz. Students work in pairs in the lab and hand in one report. '

def link(par, url, text):
    rid = par.part.relate_to(url, 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink', is_external=True)
    a = OxmlElement('w:hyperlink'); a.set(qn('r:id'), rid)
    r = OxmlElement('w:r'); t = OxmlElement('w:t'); t.text = text; r.append(t); a.append(r); par._p.append(a)

def docx_sample():
    doc = Document(); doc.core_properties.title = ''
    doc.add_heading('Course outline', level=1)
    doc.add_paragraph(LOREM * 3)
    doc.add_heading('Grading', level=3)                      # skips a level
    p = doc.add_paragraph(); p.add_run('Late work').bold = True   # looks like a heading
    doc.add_paragraph('Late work loses ten points for each day, and after one week it is not accepted any more.')
    doc.add_picture(chart_png(), width=Inches(2))            # no description
    doc.add_paragraph('Figure 1 shows the points for each of the four labs.')
    doc.add_picture(chart_png(), width=Inches(2)); doc.inline_shapes[1]._inline.docPr.set('descr', 'image1.png')
    doc.add_picture(chart_png(), width=Inches(2)); doc.inline_shapes[2]._inline.docPr.set('descr', 'Bar chart of the points for the four labs: 40, 75, 110 and 60.')
    t = doc.add_table(rows=3, cols=3)                        # no header row
    for i, row in enumerate([['Week', 'Topic', 'Lab'], ['1', 'Passwords', 'Lab A'], ['2', 'Networks', 'Lab B']]):
        for j, v in enumerate(row): t.cell(i, j).text = v
    t2 = doc.add_table(rows=2, cols=2)                       # has a header row
    for i, row in enumerate([['Name', 'Room'], ['Office hours', 'E218']]):
        for j, v in enumerate(row): t2.cell(i, j).text = v
    trPr = t2.rows[0]._tr.get_or_add_trPr(); trPr.append(OxmlElement('w:tblHeader'))
    p = doc.add_paragraph('For the reading list '); link(p, 'https://example.org/reading', 'click here')
    p = doc.add_paragraph('The site is '); link(p, 'https://example.org/course/site', 'https://example.org/course/site')
    doc.add_paragraph('- bring a laptop'); doc.add_paragraph('- bring the textbook')
    for _ in range(3): doc.add_paragraph('')
    r = doc.add_paragraph().add_run('This gray note is hard to read.'); r.font.color.rgb = RGBColor(0xAA, 0xAA, 0xAA)
    doc.save(os.path.join(here, 'sample.docx'))

def docx_plain():
    doc = Document(); doc.core_properties.title = 'Reading for week two'
    for _ in range(8): doc.add_paragraph(LOREM)
    doc.save(os.path.join(here, 'plain.docx'))

def pptx_sample():
    prs = Presentation(); prs.core_properties.title = ''
    s = prs.slides.add_slide(prs.slide_layouts[0]); s.shapes.title.text = 'Week 1'; s.placeholders[1].text = 'Keeping information safe'
    s = prs.slides.add_slide(prs.slide_layouts[5])           # title only, and the title stays empty
    s.shapes.add_picture(chart_png(), PI(1), PI(2), width=PI(3))
    tb = s.shapes.add_textbox(PI(5), PI(2), PI(3), PI(1)); r = tb.text_frame.paragraphs[0].add_run(); r.text = 'Small print about the lab'; r.font.size = Pt(12)
    s = prs.slides.add_slide(prs.slide_layouts[6])           # blank: no title at all
    g = s.shapes.add_table(2, 2, PI(1), PI(1), PI(6), PI(1.5)); g.table.first_row = False
    for i, row in enumerate([['Week', 'Topic'], ['1', 'Passwords']]):
        for j, v in enumerate(row): g.table.cell(i, j).text = v
    s = prs.slides.add_slide(prs.slide_layouts[5]); s.shapes.title.text = 'Week 1'   # same title as slide 1
    tb = s.shapes.add_textbox(PI(1), PI(2), PI(6), PI(1)); r = tb.text_frame.paragraphs[0].add_run(); r.text = 'click here'; r.hyperlink.address = 'https://example.org/reading'
    g = s.shapes.add_table(2, 2, PI(1), PI(4), PI(6), PI(1.5))                      # has a header row
    for i, row in enumerate([['Name', 'Room'], ['Office hours', 'E218']]):
        for j, v in enumerate(row): g.table.cell(i, j).text = v
    s = prs.slides.add_slide(prs.slide_layouts[5]); s.shapes.title.text = 'Summary'
    tb = s.shapes.add_textbox(PI(1), PI(2), PI(6), PI(1)); tb.text_frame.text = 'Three things to remember'
    tree = s.shapes._spTree; el = s.shapes.title._element; tree.remove(el); tree.append(el)   # the title is read last
    prs.save(os.path.join(here, 'sample.pptx'))

docx_sample(); docx_plain(); pptx_sample()
print('made', [f + ' ' + str(os.path.getsize(os.path.join(here, f))) for f in ['sample.docx', 'plain.docx', 'sample.pptx']])
