"use client";

import dynamic from "next/dynamic";
import Workspace from "../client";
import { Loader } from "../../loader";

const Canvas = dynamic(() => import("../../canvas"), {
  ssr: false,
  loading: () => (
    <div className="waitScreen">
      <Loader label="Loading editor" />
    </div>
  ),
});

export default function Board() {
  return <Workspace Canvas={Canvas} />;
}
