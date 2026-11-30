(function (root) {
  'use strict';

  function mergeAnswer(current, next, eventName) {
    var prior = String(current || ''), incoming = String(next || '');
    if (!incoming) return prior;
    if (eventName === 'agent_message' || eventName === 'text_chunk') return prior + incoming;
    if (!prior || incoming.indexOf(prior) === 0) return incoming;
    if (prior.indexOf(incoming) === 0 || prior.slice(-incoming.length) === incoming) return prior;
    return prior + incoming;
  }

  function parseFrame(frame) {
    var lines = String(frame || '').split(/\r?\n/), eventName = '', data = [];
    lines.forEach(function (line) {
      if (!line || line.charAt(0) === ':') return;
      var colon = line.indexOf(':');
      var field = colon < 0 ? line : line.slice(0, colon);
      var value = colon < 0 ? '' : line.slice(colon + 1).replace(/^ /, '');
      if (field === 'event') eventName = value;
      else if (field === 'data') data.push(value);
    });
    if (!data.length) return null;
    try { return { eventName: eventName, data: JSON.parse(data.join('\n')) }; }
    catch (e) { throw new Error('Dify returned an invalid streaming frame.'); }
  }

  async function consume(response, onUpdate) {
    if (!response || !response.body || typeof response.body.getReader !== 'function') throw new Error('Streaming is unavailable in this browser.');
    var reader = response.body.getReader();
    var decoder = new TextDecoder('utf-8');
    var buffer = '', answer = '', conversationId = '', taskId = '', terminal = false;
    function dispatch(frame) {
      var parsed = parseFrame(frame);
      if (!parsed) return;
      var data = parsed.data || {};
      var eventName = String(data.event || parsed.eventName || '');
      if (eventName === 'ping' || parsed.eventName === 'ping') return;
      if (data.conversation_id) conversationId = String(data.conversation_id);
      if (data.task_id) taskId = String(data.task_id);
      if (eventName === 'error') {
        var err = new Error(String(data.message || 'Dify could not complete this response.'));
        err.code = data.code || 'dify_stream_error';
        throw err;
      }
      if (eventName === 'message' || eventName === 'agent_message' || eventName === 'text_chunk') {
        answer = mergeAnswer(answer, data.answer != null ? data.answer : data.text, eventName);
        if (typeof onUpdate === 'function') onUpdate(answer, data);
      }
      if (eventName === 'message_end' || eventName === 'workflow_finished') {
        var finalAns = data.answer || (data.data && data.data.outputs && data.data.outputs.answer);
        if (typeof finalAns === 'string' && finalAns) {
          if (!answer || answer.length < finalAns.length) answer = finalAns;
        }
        if (typeof onUpdate === 'function' && answer) onUpdate(answer, data);
        terminal = true;
      }
    }
    try {
      while (true) {
        var chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        var boundary;
        while ((boundary = buffer.search(/\r?\n\r?\n/)) !== -1) {
          var frame = buffer.slice(0, boundary);
          var sep = buffer.slice(boundary).match(/^\r?\n\r?\n/);
          buffer = buffer.slice(boundary + (sep ? sep[0].length : 2));
          dispatch(frame);
        }
      }
      buffer += decoder.decode();
      if (buffer.trim()) dispatch(buffer);
    } catch (error) {
      try { await reader.cancel(); } catch (e) {}
      throw error;
    }
    return { answer: answer.trim(), conversationId: conversationId, taskId: taskId, terminal: terminal };
  }

  var api = { consume: consume, parseFrame: parseFrame, mergeAnswer: mergeAnswer };
  root.VoltaDifySSE = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
