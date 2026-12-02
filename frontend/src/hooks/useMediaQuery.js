import { useEffect, useState } from "react";

export default function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.matchMedia(query).matches;
  });

  useEffect(() => {
    const list = window.matchMedia(query);
    const handleChange = (event) => setMatches(event.matches);

    setMatches(list.matches);
    list.addEventListener("change", handleChange);

    return () => list.removeEventListener("change", handleChange);
  }, [query]);

  return matches;
}
