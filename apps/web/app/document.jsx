import { Children, isValidElement, useEffect, useState } from "react";
import { toPng } from "html-to-image";
import { Loader } from "./loader";
let library;
function diagramEngine() {
  if (!library)
    library = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "/mermaid.min.js";
      script.onload = () => {
        const m = window.mermaid;
        if (!m) return reject(Error("Diagram engine unavailable"));
        m.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          htmlLabels: false,
          flowchart: { htmlLabels: false },
          theme: "neutral",
          suppressErrorRendering: true,
        });
        resolve(m);
      };
      script.onerror = () => {
        library = null;
        reject(Error("Diagram engine unavailable"));
      };
      document.head.append(script);
    });
  return library;
}
function Diagram({ source }) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const m = await diagramEngine();
        if (!active) return;
        const { svg } = await m.render(
          "diagram" + crypto.randomUUID().replaceAll("-", ""),
          source,
        );
        const image = new Image();
        image.src =
          "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
        await image.decode();
        if (active) setResult({ url: image.src });
      } catch {
        if (active) setResult({ invalid: true });
      }
    }, 220);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [source]);
  if (!result)
    return (
      <div data-diagram-pending="">
        <Loader label="Drawing diagram" />
      </div>
    );
  if (result.invalid)
    return (
      <div className="invalidDiagram">
        Could not render this diagram. Check the Mermaid syntax.
        <pre>{source}</pre>
      </div>
    );
  return (
    <img className="diagramImage" alt="Mermaid diagram" src={result.url} />
  );
}
export function MarkdownBlock({ children }) {
  const child = Children.toArray(children)[0];
  if (isValidElement(child)) {
    const source = String(child.props.children).trim();
    if (
      child.props.className === "language-mermaid" ||
      (!child.props.className &&
        /^(flowchart|graph)\s+(LR|RL|TB|TD|BT)\b/.test(source))
    )
      return <Diagram key={source} source={source} />;
  }
  return <pre>{children}</pre>;
}
export async function snapshot(node) {
  const deadline = Date.now() + 60000;
  while (node.querySelector("[data-diagram-pending]")) {
    if (Date.now() > deadline)
      throw Error(
        "Diagram rendering timed out. Retry when the diagram appears.",
      );
    await new Promise((r) => setTimeout(r, 50));
  }
  await Promise.all(
    Array.from(node.querySelectorAll("img"), (img) => img.decode()),
  );
  const math = !!node.querySelector(".katex");
  if (math) {
    node.getBoundingClientRect();
    await document.fonts.ready;
  }
  const width = Math.max(node.offsetWidth, node.scrollWidth);
  const scale = Math.min(
    1,
    14000 / Math.max(width, node.scrollHeight),
    Math.sqrt(32000000 / (width * node.scrollHeight)),
  );
  const png = await toPng(node, {
    width,
    height: node.scrollHeight,
    style: { maxHeight: "none", overflow: "visible" },
    pixelRatio: scale,
    skipFonts: !math,
  });
  if (png === "data:,") throw Error("The preview could not be rendered.");
  return png;
}
