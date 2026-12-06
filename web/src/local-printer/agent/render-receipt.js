// AppKit wraps Chinese and Latin text at the printable width of a 58 mm roll.
ObjC.import('AppKit')
function run(argv) {
  const width = 164, margin = 14
  const view = $.NSTextView.alloc.initWithFrame($.NSMakeRect(0, 0, width, 120))
  view.textContainerInset = $.NSMakeSize(margin, margin)
  view.textContainer.lineFragmentPadding = 0
  view.font = $.NSFont.systemFontOfSize(10)
  if (argv[0].endsWith('.rtf')) {
    const rich = $.NSAttributedString.alloc.initWithRTFDocumentAttributes($.NSData.dataWithContentsOfFile($(argv[0])), null)
    view.textStorage.setAttributedString(rich)
  } else {
    view.string = $.NSString.stringWithContentsOfFileEncodingError($(argv[0]), $.NSUTF8StringEncoding, null)
  }
  view.textContainer.containerSize = $.NSMakeSize(width - 2 * margin, 1000000)
  view.layoutManager.ensureLayoutForTextContainer(view.textContainer)
  const height = Math.ceil(view.layoutManager.usedRectForTextContainer(view.textContainer).size.height) + 2 * margin
  view.setFrameSize($.NSMakeSize(width, height))
  const pdf = view.dataWithPDFInsideRect($.NSMakeRect(0, 0, width, height))
  if (!pdf.writeToFileAtomically($(argv[1]), true)) throw Error('Could not render receipt')
}
