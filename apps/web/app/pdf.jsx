import { useState, useEffect } from "react";
import { Loader } from "./loader";

export default function PdfImport({ file, close, insert }) {
  const [doc, setDoc] = useState(null),
    [error, fail] = useState(""),
    [end, setEnd] = useState(1),
    [start, setStart] = useState(1),
    [progress, setProgress] = useState("");
  useEffect(() => {
    let active = true,
      task;
    async function load() {
      if (file.size > 50000000) throw Error("Choose a PDF up to 50 MB.");
      const lib = await import(/* webpackIgnore: true */ "/pdfjs/pdf.min.mjs");
      lib.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
      const data = await file.arrayBuffer();
      if (!active) return;
      task = lib.getDocument({
        data,
        cMapUrl: "/pdfjs/cmaps/",
        cMapPacked: true,
        standardFontDataUrl: "/pdfjs/standard_fonts/",
        wasmUrl: "/pdfjs/wasm/",
        isEvalSupported: false,
      });
      const pdf = await task.promise;
      if (active) {
        setDoc(pdf);
        setEnd(Math.min(10, pdf.numPages));
      }
    }
    load().catch((e) => {
      if (active)
        fail(
          e.name === "PasswordException"
            ? "Unlock this PDF before importing."
            : e.message,
        );
    });
    return () => {
      active = false;
      task?.destroy();
    };
  }, [file]);
  async function render() {
    fail("");
    try {
      const images = [];
      for (let i = start; i <= end; i++) {
        setProgress("Rendering page " + i);
        const page = await doc.getPage(i);
        const original = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({
          scale: Math.min(2, 1800 / Math.max(original.width, original.height)),
        });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        await page.render({
          canvas,
          canvasContext: canvas.getContext("2d"),
          viewport,
          background: "white",
        }).promise;
        const dataURL = canvas.toDataURL("image/jpeg", 0.9);
        if (dataURL.length > 7000000 || dataURL === "data:,")
          throw Error("Page is too large to upload.");
        images.push({
          page: i,
          dataURL,
          width: canvas.width / 2,
          height: canvas.height / 2,
        });
        page.cleanup();
      }
      await insert(images, setProgress);
      close();
    } catch (e) {
      fail(e.message);
      setProgress("");
    }
  }
  return (
    <div className="veil">
      <section className="pdfImport" role="dialog" aria-label="Import PDF">
        <h2>Annotate PDF</h2>
        <p>{file.name}</p>
        {doc ? (
          <>
            <p>
              {doc.numPages} pages · Choose up to 10 at a time. Pages are added
              as locked images. Use the pen, highlighter or text tools to
              annotate them.
            </p>
            <div className="row">
              <label>
                From{" "}
                <input
                  type="number"
                  min="1"
                  max={doc.numPages}
                  value={start}
                  onChange={(e) => setStart(Number(e.target.value))}
                />
              </label>
              <label>
                To{" "}
                <input
                  type="number"
                  min={start}
                  max={doc.numPages}
                  value={end}
                  onChange={(e) => setEnd(Number(e.target.value))}
                />
              </label>
            </div>
          </>
        ) : (
          !error && <Loader label="Reading PDF" />
        )}
        {error && <p role="alert">{error}</p>}
        <div className="row">
          <button disabled={!!progress} onClick={close}>
            Cancel
          </button>
          {doc && (
            <button
              className="primary"
              disabled={
                !!progress ||
                !Number.isInteger(start) ||
                !Number.isInteger(end) ||
                start < 1 ||
                end < start ||
                end > doc.numPages ||
                end - start >= 10
              }
              onClick={render}
            >
              {progress ? <Loader label={progress} /> : "Insert pages"}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
