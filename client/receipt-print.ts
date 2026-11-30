const printStyles = `
  @page {
    size: A5 portrait;
    margin: 0;
  }
  @media print {
    html, body {
      margin: 0;
      padding: 0;
      background: white;
    }
    img {
      display: block;
      width: 148mm;
      height: auto;
      max-height: 210mm;
      object-fit: contain;
      break-inside: avoid;
    }
    img + img {
      break-before: page;
    }
  }
`;

export async function printReceiptSheets(sheets: string[], title: string) {
  const frame = document.createElement('iframe');
  frame.className = 'receipt-print-frame';
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  document.body.append(frame);

  try {
    const page = frame.contentDocument;
    const printingWindow = frame.contentWindow;
    if (!page || !printingWindow) throw new Error('Print document is unavailable');

    page.title = title;
    const style = page.createElement('style');
    style.textContent = printStyles;
    page.head.append(style);
    const images = sheets.map((source) => {
      const image = page.createElement('img');
      image.alt = '';
      image.src = source;
      page.body.append(image);
      return image;
    });
    await Promise.all(images.map((image) => image.decode()));

    // Lay out the decoded sheets before the browser snapshots the print document.
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    printingWindow.addEventListener('afterprint', () => frame.remove(), { once: true });
    printingWindow.print();
  } catch (error) {
    frame.remove();
    throw error;
  }
}
