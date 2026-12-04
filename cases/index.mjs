// Every case, in category order. A case is:
//   id        unique, "<category>.<provider>.<what>"
//   category  limits | formats | features | tools | streaming | usage | errors
//   title     one line, what it checks
//   format    a key of FORMATS in src/providers.mjs
//   body      ({ model, stream }) => request body (Gemini puts the model in the path)
//   stream    true to request a streamed response
//   compare   { ignore: [paths], exact: [paths], checks: [{ kind, path }] }  optional (see src/compare.mjs)
//   expect    { status } or { anyStatus: true }  optional: by default the provider must succeed, else the case is invalid
//   costly    true for cases that send large or expensive requests (opt in with --include-costly)
//   steps     instead of body: a multi-turn flow, each step { body: ({ model, prev }) => ..., stream? }
//   sweep     true for the size sweep (large uploads; opt in with --sweep)
//   rawBody   a literal request body string, or ({ model }) => string (for bytes JSON.stringify can't produce)
//   source    URL of the doc or bug report the case reproduces
import { limits } from './limits.mjs';
import { formats } from './formats.mjs';
import { features } from './features.mjs';
import { tools } from './tools.mjs';
import { streaming } from './streaming.mjs';
import { usage } from './usage.mjs';
import { errors } from './errors.mjs';
import { compat } from './compat.mjs';
import { gemini } from './gemini.mjs';
import { multiturn } from './multiturn.mjs';
import { params } from './params.mjs';
import { tooledge } from './tooledge.mjs';
import { sizes } from './sizes.mjs';
import { errors2 } from './errors2.mjs';
import { files } from './files.mjs';
import { native } from './native.mjs';
import { bugs } from './bugs.mjs';
import { bugs2 } from './bugs2.mjs';

export const CASES = [...limits, ...formats, ...features, ...tools, ...streaming, ...usage, ...errors, ...gemini, ...compat, ...multiturn, ...params, ...tooledge, ...sizes, ...errors2, ...files, ...native, ...bugs, ...bugs2];
