import { useEffect, useState } from "react";
import backend from "@/backend";
import { meSchema, type Me } from "@design-terse/schemas";

/** The signed-in user: undefined while loading, null when signed out. */
export function useMe() {
  const [me, setMe] = useState<Me | null>();

  useEffect(() => {
    backend
      .get("/me")
      .then((res) => setMe(meSchema.parse(res.data)))
      .catch(() => setMe(null));
  }, []);

  return me;
}
