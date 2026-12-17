import { l as legacy } from "@atp/lex";
import type { l } from "@atproto/lex-schema";

export * from "@atproto/lex-schema";

// The current XRPC client and server use instanceof to recognize methods.
// Keep their method descriptors until both transports accept upstream schemas.
function paramsForTransport<P extends l.ParamsSchema>(
  params: P,
): legacy.ParamsSchema<
  {
    [K in keyof P["shape"]]: legacy.Validator<l.InferOutput<P["shape"][K]>>;
  }
>;
function paramsForTransport(params: l.ParamsSchema) {
  const validators = Object.fromEntries(
    Object.entries(params.shape).map(([key, validator]) => [
      key,
      new TransportSchema<l.Param | undefined>(validator),
    ]),
  );
  // URL coercion relies on upstream schema classes for arrays and defaults.
  const schema = new legacy.ParamsSchema(validators);
  schema.fromURLSearchParams = params.fromURLSearchParams.bind(params);
  schema.toURLSearchParams = params.toURLSearchParams.bind(params);
  return schema;
}

// Legacy XRPC reads failure.error, whereas upstream exposes failure.reason.
class TransportSchema<T> extends legacy.Schema<T> {
  constructor(private readonly schema: l.Schema<T>) {
    super();
  }

  validateInContext(input: unknown, ctx: legacy.ValidatorContext) {
    const result = this.schema.safeParse(input);
    if (result.success) return ctx.success(result.value);
    return ctx.failure(
      new legacy.IssueCustom(ctx.path, input, result.reason.message),
    );
  }
}

// Binary and empty payloads must keep an absent schema.
type TransportBody<P extends l.Payload> = P["schema"] extends l.Validator
  ? TransportSchema<l.InferOutput<P["schema"]>>
  : undefined;

function payloadForTransport<P extends l.Payload>(payload: P): legacy.Payload<
  P["encoding"],
  Extract<TransportBody<P>, legacy.PayloadBody<P["encoding"]>>
>;
function payloadForTransport(payload: l.Payload) {
  return legacy.payload(
    payload.encoding,
    payload.schema && new TransportSchema(payload.schema),
  );
}

export function query<
  const N extends l.NsidString,
  P extends l.ParamsSchema,
  O extends l.Payload,
  const E extends readonly string[] | undefined = undefined,
>(
  nsid: N,
  params: P,
  output: O,
  errors?: E,
) {
  return legacy.query(
    nsid,
    paramsForTransport(params),
    payloadForTransport(output),
    errors,
  );
}

export function procedure<
  const N extends l.NsidString,
  P extends l.ParamsSchema,
  I extends l.Payload,
  O extends l.Payload,
  const E extends readonly string[] | undefined = undefined,
>(
  nsid: N,
  params: P,
  input: I,
  output: O,
  errors?: E,
) {
  return legacy.procedure(
    nsid,
    paramsForTransport(params),
    payloadForTransport(input),
    payloadForTransport(output),
    errors,
  );
}
