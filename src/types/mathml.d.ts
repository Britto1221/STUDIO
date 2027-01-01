import type { Attributes, HTMLAttributes } from "react";

type MathAttributes = HTMLAttributes<HTMLElement> & Attributes;

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      math: MathAttributes & { display?: "inline" | "block"; xmlns?: string };
      mrow: MathAttributes;
      mi: MathAttributes;
      mo: MathAttributes;
      mn: MathAttributes;
      mtext: MathAttributes;
      mfrac: MathAttributes;
      msqrt: MathAttributes;
      msub: MathAttributes;
      msup: MathAttributes;
      msubsup: MathAttributes;
      mspace: MathAttributes & { width?: string };
    }
  }
}

export {};
