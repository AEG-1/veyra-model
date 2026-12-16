'use strict';

function classifySourceFieldState(source, field) {
  if (!Object.prototype.hasOwnProperty.call(source, field)) return 'absent';
  const value = source[field];
  if (value === undefined) return 'undefined';
  if (value === null) return 'null';
  if (typeof value === 'string') return value.trim().length === 0 ? 'empty_string' : 'nonempty_string';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 'non_finite_number';
    return value === 0 ? 'number_zero' : value > 0 ? 'number_positive' : 'number_negative';
  }
  if (typeof value === 'boolean') return value ? 'boolean_true' : 'boolean_false';
  if (Array.isArray(value)) return value.length === 0 ? 'empty_array' : 'nonempty_array';
  if (typeof value === 'object') return Object.keys(value).length === 0 ? 'empty_object' : 'nonempty_object';
  return 'malformed_type';
}

module.exports = { classifySourceFieldState };
