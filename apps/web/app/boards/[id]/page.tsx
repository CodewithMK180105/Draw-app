"use client";

import dynamic from "next/dynamic";
import Workspace from "../client";
import { Loader } from "../../loader";

const Canvas = dynamic(() => import("../../canvas"), {
  ssr: false,
  loading: () => <Loader label="Loading editor" />,
});

export default function Board() {
  return <Workspace Canvas={Canvas} />;
}
