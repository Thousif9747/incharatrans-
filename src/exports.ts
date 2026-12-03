
export async function spreadsheet(name:string,sheets:Record<string,object[]>){
 const xlsx=await import('xlsx')
 const book=xlsx.utils.book_new()
 for(const [title,rows] of Object.entries(sheets)){
  const flat=rows.map(row=>Object.fromEntries(Object.entries(row).map(([key,value])=>[key,value&&typeof value==='object'?JSON.stringify(value):value])))
  xlsx.utils.book_append_sheet(book,xlsx.utils.json_to_sheet(flat),title.slice(0,31))
 }
 xlsx.writeFile(book,name+'.xlsx')
}
export async function pdf(name:string,title:string,summary:string[],headers:string[],rows:(string|number)[][]){
 const [{jsPDF},{autoTable}]=await Promise.all([import('jspdf'),import('jspdf-autotable')])
 const doc=new jsPDF()
 doc.setFillColor(7,89,133)
 doc.rect(0,0,210,32,'F')
 doc.setTextColor('#ffffff')
 doc.setFontSize(20)
 doc.text(title,14,21)
 doc.setTextColor('#0f172a')
 doc.setFontSize(10)
 const lines=summary.flatMap(line=>doc.splitTextToSize(line.replaceAll('₹','INR '),181) as string[])
 doc.text(lines,14,42)
 autoTable(doc,{startY:46+lines.length*5,head:[headers],body:rows.map(row=>row.map(value=>String(value).replaceAll('₹','INR '))),headStyles:{fillColor:[7,89,133]}})
 doc.save(name.replaceAll('/','-')+'.pdf')
}
