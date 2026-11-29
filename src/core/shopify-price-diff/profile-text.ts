const unsafeText = /[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069\uFEFF\uD800-\uDFFF]/u;

export const isSafeProfileText = (value: string): boolean => value.trim() !== '' && !unsafeText.test(value);
