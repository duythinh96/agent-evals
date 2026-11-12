export function toolResponse(
  url: string,
  body: any,
  tool: any,
  args: Record<string, unknown>,
): Response {
  const anthropic = new URL(url).pathname.endsWith("/messages");
  if (anthropic) {
    const message = {
      id: "msg_tool",
      type: "message",
      role: "assistant",
      model: body.model,
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage: { input_tokens: 20, output_tokens: 0 },
    };
    const frames = [
      { type: "message_start", message },
      {
        type: "content_block_start",
        index: 0,
        content_block: {
          type: "tool_use",
          id: "call_tool",
          name: tool.name,
          input: {},
        },
      },
      {
        type: "content_block_delta",
        index: 0,
        delta: { type: "input_json_delta", partial_json: JSON.stringify(args) },
      },
      { type: "content_block_stop", index: 0 },
      {
        type: "message_delta",
        delta: { stop_reason: "tool_use", stop_sequence: null },
        usage: { output_tokens: 30 },
      },
      { type: "message_stop" },
    ];
    return new Response(
      frames
        .map((f) => `event: ${f.type}\ndata: ${JSON.stringify(f)}\n\n`)
        .join(""),
      { headers: { "content-type": "text/event-stream" } },
    );
  }
  const item = {
    id: "fc_tool",
    type: "function_call",
    status: "completed",
    call_id: "call_tool",
    name: tool.name,
    ...(tool.namespace ? { namespace: tool.namespace } : {}),
    arguments: JSON.stringify(args),
  };
  const response = {
    id: "resp_tool",
    object: "response",
    model: body.model,
    status: "completed",
    output: [item],
    usage: { input_tokens: 20, output_tokens: 30, total_tokens: 50 },
  };
  const frames = [
    {
      type: "response.created",
      response: { ...response, status: "in_progress", output: [] },
    },
    {
      type: "response.output_item.added",
      output_index: 0,
      item: { ...item, status: "in_progress", arguments: "" },
    },
    {
      type: "response.function_call_arguments.delta",
      item_id: item.id,
      output_index: 0,
      delta: item.arguments,
    },
    {
      type: "response.function_call_arguments.done",
      item_id: item.id,
      output_index: 0,
      arguments: item.arguments,
    },
    { type: "response.output_item.done", output_index: 0, item },
    { type: "response.completed", response },
  ];
  return new Response(
    frames
      .map(
        (f, i) =>
          `event: ${f.type}\ndata: ${JSON.stringify({ ...f, sequence_number: i })}\n\n`,
      )
      .join(""),
    { headers: { "content-type": "text/event-stream" } },
  );
}
