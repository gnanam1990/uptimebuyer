// Whether a <Renderer> onError report means part of the answer is missing. react-lang calls onError with [] when the
// program renders cleanly (and again whenever earlier errors resolve), and it can report warnings for programs that
// still render; neither may raise the "could not be shown" notice. Anything else (a parse, runtime or render error)
// does.
export interface RendererErrorLike {
  severity?: string;
}

export function renderFailedFrom(errors: readonly RendererErrorLike[]): boolean {
  return errors.some((e) => e.severity !== 'warning');
}
