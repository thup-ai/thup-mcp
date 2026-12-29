export type CloneBlendMode = "normal" | "heal";
export interface RetouchPoint {
    /** Image-pixel X in `[0, width]`. */
    x: number;
    /** Image-pixel Y in `[0, height]`. */
    y: number;
}
export interface RetouchRect {
    x: number;
    y: number;
    width: number;
    height: number;
}
