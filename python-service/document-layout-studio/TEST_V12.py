import unittest,tempfile,zipfile,shutil,os
from pathlib import Path
import fitz
from visual import visual_model,png_page
from legacy import prepare_upload
from layout import transform, paragraphs
from TEST import XML
class VisualTests(unittest.TestCase):
 def test_visual(self):
  with tempfile.TemporaryDirectory() as d:
   p=Path(d); src=p/'master.docx'
   with zipfile.ZipFile(src,'w') as z:z.writestr('word/document.xml',XML)
   doc=fitz.open();page=doc.new_page();page.insert_text((72,80),'Hello Alice Smith!');doc.save(p/'output.pdf');doc.close()
   m=visual_model(src,p/'output.pdf');self.assertEqual(m['mapped_lines'],1)
   line=m['lines'][0]; self.assertEqual(line['text'],'Hello Alice Smith!')
   coords=[c for c in line['chars'] if 6<=c['a']<17]
   self.assertEqual((coords[0]['a'],coords[-1]['b']),(6,17))
   self.assertTrue(png_page(p/'output.pdf',0).startswith(b'\x89PNG'))
   transform(src,p/'new.docx',[dict(part=line['part'],index=line['index'],start=6,end=17,name='Employee_Name',original='Alice Smith')],{'Employee_Name':'Bob'})
   self.assertEqual(paragraphs(p/'new.docx')[0]['text'],'Hello Bob!')
   p2=p/'folder';p2.mkdir();new,ref=prepare_upload(p2,src.read_bytes(),'sample.docx','LibreOffice')
   self.assertEqual(new.read_bytes(),src.read_bytes());self.assertIsNone(ref)
   with self.assertRaises(ValueError):prepare_upload(p2,b'invalid','bad.doc','LibreOffice')
if __name__=='__main__':unittest.main()
