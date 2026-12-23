import "server-only";
import { cookies } from "next/headers";
import { createClient, identify, configuration } from "./config";
export async function serverClient(writable = false) {
  const jar = await cookies();
  return createClient({
    getAll: () => jar.getAll(),
    setAll: (updates) => {
      // Proxy writes refresh cookies before Server Components run.
      if (writable)
        for (const { name, value, options } of updates)
          jar.set(name, value, options);
    },
  });
}
export async function session() {
  if (configuration().mode !== "connected") return null;
  return identify(await serverClient());
}
