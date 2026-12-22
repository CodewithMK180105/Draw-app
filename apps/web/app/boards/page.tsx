"use client";
import { Loader } from "../loader";

import dynamic from "next/dynamic";

const Workspace = dynamic(() => import("../workspace"), {
  ssr: false,
  loading: () => (
    <div className="waitScreen">
      <Loader label="Loading workspace" />
    </div>
  ),
});
export default function Boards() {
  return <Workspace />;
}
