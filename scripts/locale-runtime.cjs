'use strict';

// Translator context stays in source catalogs; Chrome and our runtime need only these fields.
function runtimeMessages(messages) {
  return Object.fromEntries(Object.entries(messages).map(([key, { message, placeholders }]) => [key, {
    message,
    ...(placeholders ? { placeholders: Object.fromEntries(Object.entries(placeholders)
      .map(([name, { content }]) => [name, { content }])) } : {})
  }]));
}

function runtimeCalendar({ description, ...calendar }) {
  return calendar;
}

module.exports = { runtimeMessages, runtimeCalendar };
