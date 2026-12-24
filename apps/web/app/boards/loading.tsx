import { Loader } from "../loader";

export default function Loading() {
  return (
    <div className="waitScreen">
      <Loader label="Loading workspace" />
    </div>
  );
}
