import { IArgs } from "@/providers/contexts/interfaces/ISceneElement";

export interface IFade extends IArgs {
  speed?: number;
  transitionMask?: string;
  invertTransition?: boolean;
}

export interface IFadeOptions extends IArgs {
  color?: 'black' | 'white';
}
