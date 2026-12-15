import { Anybody, Archivo } from "next/font/google";

/** Anybody (numerals, brand, tickers) and Archivo (everything else), with the width axis so Anybody can run at 150%. */
export const anybody = Anybody({ subsets: ["latin"], axes: ["wdth"], display: "swap", variable: "--font-anybody" });
export const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], display: "swap", variable: "--font-archivo" });
