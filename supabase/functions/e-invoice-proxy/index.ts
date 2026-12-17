import { createEInvoiceProxyHandler } from './handler.ts';

declare const Deno: {
  env: { get(key: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

const handler = createEInvoiceProxyHandler({
  env: Deno.env,
});

Deno.serve(handler);
