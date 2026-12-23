import { Wordmark, Label } from "./typography";
export default function Loading() {
  return (
    <div className="loading" role="status">
      <Wordmark />
      <i />
      <Label>Opening the museum</Label>
    </div>
  );
}
