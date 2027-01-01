const TYPES = { Uint8Array, Uint16Array, Uint32Array, Int32Array, Float32Array } as const;
type Name = keyof typeof TYPES;
const KIND = "ant-kingdom-save";

/** 저장본을 파일로 내보낼 글로 바꾼다. 배열은 base64로 담는다. */
export function encodeSave(save: unknown): string {
  return JSON.stringify({ kind: KIND, save }, (_, v) => {
    if (!ArrayBuffer.isView(v)) return v;
    const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
    let text = "";
    for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return { $type: v.constructor.name, data: btoa(text) };
  });
}

/** 내보낸 글을 저장본으로 되돌린다. 내용 검사는 fromSave가 한다. */
export function decodeSave(text: string): unknown {
  let parsed: { kind?: unknown; save?: unknown };
  try {
    parsed = JSON.parse(text, (_, v) => {
      if (!v || typeof v !== "object" || typeof v.$type !== "string") return v;
      const Type = Object.hasOwn(TYPES, v.$type) ? TYPES[v.$type as Name] : undefined;
      if (!Type) throw new Error("알 수 없는 배열");
      return new Type(Uint8Array.from(atob(v.data), (c) => c.charCodeAt(0)).buffer);
    });
  } catch {
    throw new Error("개미 왕국의 저장 파일이 아닙니다.");
  }
  if (parsed?.kind !== KIND) throw new Error("개미 왕국의 저장 파일이 아닙니다.");
  return parsed.save;
}
