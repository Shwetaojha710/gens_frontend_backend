import tempfile, zipfile, unittest
from pathlib import Path
import fitz
from layout import paragraphs, transform, validate_mapping, dynamic_check, section_list, change_margins
XML='''<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Hello Alice</w:t></w:r><w:r><w:t> Smith</w:t></w:r><w:r><w:t>!</w:t></w:r></w:p><w:sectPr><w:pgMar w:top="1440" w:bottom="1440" w:left="1440" w:right="1440" w:header="720" w:footer="720"/></w:sectPr></w:body></w:document>'''
class Tests(unittest.TestCase):
 def test_mapping(self):
    with tempfile.TemporaryDirectory() as d:
      src,out,rev=[Path(d)/x for x in ('src.docx','out.docx','rev.docx')]
      with zipfile.ZipFile(src,'w') as z:z.writestr('word/document.xml',XML);z.writestr('word/styles.xml','unchanged')
      before=src.read_bytes()
      m=dict(part='word/document.xml',index=0,start=6,end=17,name='Employee',original='Alice Smith')
      transform(src,out,[m],{'Employee':'Bob'})
      self.assertEqual(paragraphs(out)[0]['text'],'Hello Bob!')
      self.assertEqual(section_list(src),section_list(out));self.assertEqual(src.read_bytes(),before)
      with zipfile.ZipFile(out) as z:self.assertEqual(z.read('word/styles.xml'),b'unchanged');self.assertIn(b'<w:b/>',z.read('word/document.xml'))
      with self.assertRaises(ValueError):validate_mapping(src,[m,m])
      change_margins(src,rev,{1:{'top':25.4,'bottom':12.7}})
      self.assertEqual(section_list(rev)[0]['bottom'],'720');self.assertEqual(paragraphs(src),paragraphs(rev))
 def test_pdf_check(self):
    with tempfile.TemporaryDirectory() as d:
      paths=[Path(d)/x for x in ('a.pdf','b.pdf','c.pdf','d.pdf')]
      for path,word,shift in zip(paths,['Alice','Bob','Bob','VeryLongName'],[0,0,10,0]):
        doc=fitz.open();p=doc.new_page();p.insert_text((72,72),word,fontsize=12);p.insert_text((72,120+shift),'Static body',fontsize=12);doc.save(path);doc.close()
      m=[{'original':'Alice','name':'Employee'}]
      self.assertTrue(dynamic_check(paths[0],paths[1],m,{'Employee':'Bob'})['pass'])
      self.assertFalse(dynamic_check(paths[0],paths[2],m,{'Employee':'Bob'})['pass'])
      self.assertFalse(dynamic_check(paths[0],paths[3],m,{'Employee':'VeryLongName'})['pass'])
if __name__=='__main__':unittest.main()
