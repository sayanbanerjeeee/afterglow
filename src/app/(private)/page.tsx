import Entrance from "@/museum/entrance";
import { Collection } from "@/components/collection";
export default function Home() {
  return (
    <>
      <Entrance />
      <div id="collection">
        <Collection view="Selected memories" />
      </div>
    </>
  );
}
