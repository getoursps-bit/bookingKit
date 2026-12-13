"use client";

import { useEffect, useState } from "react";

/** The business name as it is typed in the setup form's name field, for the look preview. */
export function PreviewName({ fieldId, fallback }: { fieldId: string; fallback: string }) {
  const [name, setName] = useState("");
  useEffect(() => {
    const field = document.getElementById(fieldId);
    if (!(field instanceof HTMLInputElement)) return;
    const update = () => setName(field.value.trim());
    update();
    field.addEventListener("input", update);
    return () => field.removeEventListener("input", update);
  }, [fieldId]);
  return <span className="truncate font-bold">{name || fallback}</span>;
}
