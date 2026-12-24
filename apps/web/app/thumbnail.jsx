import { useEffect, useRef, useState } from "react";
import { Loader } from "./loader";
import { orderScene } from "./scene-order";

async function loadFile(file) {
  const response = await fetch(file.dataURL);
  if (!response.ok) throw Error("Image unavailable");
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ ...file, dataURL: reader.result });
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
async function draw(board, request) {
  const data = await request("preview", { id: board.id });
  if (!data) return null;
  const visible = Object.values(data.scene).filter((e) => !e.isDeleted);
  if (!visible.length) return null;
  const { exportToCanvas, restoreElements } = await import("@excalidraw/excalidraw");
  const elements = restoreElements(orderScene(visible), null);
  if (!elements.length) return null;
  const files = {};
  for (const e of elements) {
    if (!e.fileId || files[e.fileId]) continue;
    if (e.customData?.kmn) {
      const { renderCard } = await import("./card");
      files[e.fileId] = {
        id: e.fileId,
        dataURL: await renderCard(e.customData.kmn),
        mimeType: "image/png",
        created: Date.now(),
      };
    } else if (data.files[e.fileId])
      files[e.fileId] = await loadFile(data.files[e.fileId]);
  }
  const canvas = await exportToCanvas({
    elements,
    files,
    appState: { exportBackground: false },
    exportPadding: 14,
    maxWidthOrHeight: 540,
  });
  return canvas.toDataURL();
}
// Serialize rendering to limit the number of offscreen canvases and React roots.
let queue = Promise.resolve();
export default function Thumbnail({ board, request }) {
  const ref = useRef(null);
  const [image, setImage] = useState();
  useEffect(() => {
    let active = true;
    setImage(undefined);
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        queue = queue.then(async () => {
          if (!active) return;
          try {
            const url = await draw(board, request);
            if (active) setImage(url);
          } catch {
            if (active) setImage(false);
          }
        });
      },
      { rootMargin: "100px" },
    );
    observer.observe(ref.current);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [board.id, board.updated, request]);
  return (
    <div ref={ref} className="cover previewCover">
      {image === undefined ? (
        <Loader label="Preview" />
      ) : image ? (
        <img src={image} alt="Board preview" />
      ) : (
        <span>{image === false ? "Preview unavailable" : "Blank canvas"}</span>
      )}
    </div>
  );
}
