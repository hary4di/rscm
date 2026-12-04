// Config flat langsung, BUKAN lewat FlatCompat.
// FlatCompat + eslint-config-next di ESLint 9.39 jatuh dengan
// "Converting circular structure to JSON" saat memvalidasi skema, dan
// pesannya tidak menyebut config mana yang salah.
import next from "eslint-config-next";
import vitals from "eslint-config-next/core-web-vitals";
import ts from "eslint-config-next/typescript";

const konfig = [
  { ignores: [".next/**", "node_modules/**", "next-env.d.ts"] },
  ...(Array.isArray(next) ? next : [next]),
  ...(Array.isArray(vitals) ? vitals : [vitals]),
  ...(Array.isArray(ts) ? ts : [ts]),
];

export default konfig;
