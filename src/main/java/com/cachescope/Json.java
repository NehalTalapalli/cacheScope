package com.cachescope;

import java.lang.reflect.RecordComponent;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Minimal JSON support so the project needs no library.
 *
 * <p>{@link #parse}: object → LinkedHashMap, array → ArrayList, whole number → Long,
 * other number → Double, plus String, Boolean and null. Strict: rejects duplicate keys and trailing text.
 *
 * <p>{@link #write}: also writes any Java <b>record</b> as an object whose keys are the record's
 * field names, enums as their name, and NaN/Infinity as null (JSON has no NaN).
 */
public final class Json {

    private final String s;
    private int pos;

    private Json(String s) {
        this.s = s;
    }

    // ================================================================== writing

    public static String write(Object value, boolean pretty) {
        StringBuilder out = new StringBuilder();
        write(out, value, pretty, 0);
        return out.toString();
    }

    private static void write(StringBuilder out, Object v, boolean pretty, int indent) {
        if (v == null) {
            out.append("null");
        } else if (v instanceof String) {
            quote(out, (String) v);
        } else if (v instanceof Double || v instanceof Float) {
            double d = ((Number) v).doubleValue();
            if (!Double.isFinite(d)) out.append("null");
            else if (d == Math.rint(d) && Math.abs(d) < 1e15) out.append((long) d);
            else out.append(d);
        } else if (v instanceof Number || v instanceof Boolean) {
            out.append(v);
        } else if (v instanceof Enum) {
            quote(out, ((Enum<?>) v).name());
        } else if (v instanceof Record) {
            Map<String, Object> m = new LinkedHashMap<>();
            for (RecordComponent c : v.getClass().getRecordComponents()) {
                try {
                    m.put(c.getName(), c.getAccessor().invoke(v));
                } catch (ReflectiveOperationException e) {
                    throw new IllegalStateException("cannot read " + c.getName(), e);
                }
            }
            write(out, m, pretty, indent);
        } else if (v instanceof Map) {
            Map<?, ?> m = (Map<?, ?>) v;
            if (m.isEmpty()) {
                out.append("{}");
                return;
            }
            out.append('{');
            Iterator<? extends Map.Entry<?, ?>> it = m.entrySet().iterator();
            while (it.hasNext()) {
                Map.Entry<?, ?> e = it.next();
                newline(out, pretty, indent + 1);
                quote(out, String.valueOf(e.getKey()));
                out.append(pretty ? ": " : ":");
                write(out, e.getValue(), pretty, indent + 1);
                if (it.hasNext()) out.append(',');
            }
            newline(out, pretty, indent);
            out.append('}');
        } else if (v instanceof Collection) {
            Collection<?> c = (Collection<?>) v;
            boolean nested = c.stream().anyMatch(x -> x instanceof Map || x instanceof Collection || x instanceof Record);
            out.append('[');
            Iterator<?> it = c.iterator();
            while (it.hasNext()) {
                if (nested) newline(out, pretty, indent + 1);
                write(out, it.next(), pretty, indent + 1);
                if (it.hasNext()) out.append(pretty && !nested ? ", " : ",");
            }
            if (nested && !c.isEmpty()) newline(out, pretty, indent);
            out.append(']');
        } else {
            throw new IllegalArgumentException("cannot write " + v.getClass().getName() + " as JSON");
        }
    }

    private static void newline(StringBuilder out, boolean pretty, int indent) {
        if (pretty) out.append('\n').append("  ".repeat(indent));
    }

    private static void quote(StringBuilder out, String s) {
        out.append('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"': out.append("\\\""); break;
                case '\\': out.append("\\\\"); break;
                case '\n': out.append("\\n"); break;
                case '\r': out.append("\\r"); break;
                case '\t': out.append("\\t"); break;
                default:
                    if (c < 0x20) out.append(String.format("\\u%04x", (int) c));
                    else out.append(c);
            }
        }
        out.append('"');
    }

    // ================================================================== parsing

    /** @throws IllegalArgumentException for invalid JSON */
    public static Object parse(String text) {
        if (text == null) throw new IllegalArgumentException("JSON text must not be null");
        Json p = new Json(text);
        p.ws();
        Object v = p.value(0);
        p.ws();
        if (p.pos != text.length()) throw p.error("unexpected text after the JSON value");
        return v;
    }

    private Object value(int depth) {
        if (depth > 64) throw error("nested too deeply");
        char c = peek();
        if (c == '{') return object(depth);
        if (c == '[') return array(depth);
        if (c == '"') return string();
        if (c == '-' || (c >= '0' && c <= '9')) return number();
        if (s.startsWith("true", pos)) { pos += 4; return Boolean.TRUE; }
        if (s.startsWith("false", pos)) { pos += 5; return Boolean.FALSE; }
        if (s.startsWith("null", pos)) { pos += 4; return null; }
        throw error(pos >= s.length() ? "unexpected end of input" : "unexpected character '" + c + "'");
    }

    private Map<String, Object> object(int depth) {
        pos++;
        Map<String, Object> m = new LinkedHashMap<>();
        ws();
        if (peek() == '}') { pos++; return m; }
        while (true) {
            ws();
            if (peek() != '"') throw error("expected a quoted key");
            String key = string();
            ws();
            expect(':');
            ws();
            Object v = value(depth + 1);
            if (m.containsKey(key)) throw error("duplicate key \"" + key + "\"");
            m.put(key, v);
            ws();
            if (peek() == '}') { pos++; return m; }
            expect(',');
        }
    }

    private List<Object> array(int depth) {
        pos++;
        List<Object> list = new ArrayList<>();
        ws();
        if (peek() == ']') { pos++; return list; }
        while (true) {
            ws();
            list.add(value(depth + 1));
            ws();
            if (peek() == ']') { pos++; return list; }
            expect(',');
        }
    }

    private String string() {
        pos++;
        StringBuilder sb = new StringBuilder();
        while (true) {
            if (pos >= s.length()) throw error("unterminated string");
            char c = s.charAt(pos++);
            if (c == '"') return sb.toString();
            if (c < 0x20) throw error("control character in string");
            if (c != '\\') { sb.append(c); continue; }
            if (pos >= s.length()) throw error("unterminated escape");
            char e = s.charAt(pos++);
            switch (e) {
                case '"': case '\\': case '/': sb.append(e); break;
                case 'b': sb.append('\b'); break;
                case 'f': sb.append('\f'); break;
                case 'n': sb.append('\n'); break;
                case 'r': sb.append('\r'); break;
                case 't': sb.append('\t'); break;
                case 'u':
                    try {
                        sb.append((char) Integer.parseInt(s.substring(pos, pos + 4), 16));
                    } catch (RuntimeException ex) {
                        throw error("bad \\u escape");
                    }
                    pos += 4;
                    break;
                default: throw error("bad escape \\" + e);
            }
        }
    }

    private Object number() {
        int start = pos;
        if (peek() == '-') pos++;
        if (peek() == '0') pos++;
        else if (!digits()) throw error("invalid number");
        boolean whole = true;
        if (peek() == '.') { pos++; whole = false; if (!digits()) throw error("digit expected after '.'"); }
        if (peek() == 'e' || peek() == 'E') {
            pos++;
            whole = false;
            if (peek() == '+' || peek() == '-') pos++;
            if (!digits()) throw error("digit expected in exponent");
        }
        String t = s.substring(start, pos);
        if (whole) {
            try {
                return Long.parseLong(t);
            } catch (NumberFormatException tooBig) {
                // fall through
            }
        }
        return Double.parseDouble(t);
    }

    private boolean digits() {
        int start = pos;
        while (peek() >= '0' && peek() <= '9') pos++;
        return pos > start;
    }

    private void ws() {
        while (pos < s.length() && " \t\n\r".indexOf(s.charAt(pos)) >= 0) pos++;
    }

    private char peek() {
        return pos < s.length() ? s.charAt(pos) : '\0';
    }

    private void expect(char c) {
        if (peek() != c) throw error("expected '" + c + "'");
        pos++;
    }

    private IllegalArgumentException error(String msg) {
        return new IllegalArgumentException("Invalid JSON: " + msg + " at position " + pos);
    }

    // ================================================================== typed reading

    /**
     * Typed access to a parsed JSON object. Remembers which keys were read so {@link #done()}
     * can reject unknown (usually misspelled) fields. Error messages name the exact field.
     */
    public static final class Obj {
        private final Map<?, ?> map;
        private final String path;
        private final Set<String> used = new HashSet<>();

        public Obj(Object value, String path) {
            if (!(value instanceof Map)) throw new IllegalArgumentException(path + " must be a JSON object");
            this.map = (Map<?, ?>) value;
            this.path = path;
        }

        public boolean has(String k) {
            used.add(k);
            return map.containsKey(k);
        }

        public Object raw(String k) {
            used.add(k);
            return map.get(k);
        }

        private Object required(String k) {
            if (!has(k)) throw new IllegalArgumentException(path + "." + k + " is required");
            return map.get(k);
        }

        public String str(String k, String def) {
            Object v = def == null ? required(k) : (has(k) ? raw(k) : def);
            if (!(v instanceof String)) throw new IllegalArgumentException(path + "." + k + " must be a string");
            return (String) v;
        }

        public int integer(String k, int def) {
            return has(k) ? toInt(raw(k), path + "." + k) : def;
        }

        public long lng(String k, long def) {
            return has(k) ? toLong(raw(k), path + "." + k) : def;
        }

        public double num(String k, double def) {
            return has(k) ? toDouble(raw(k), path + "." + k) : def;
        }

        public boolean bool(String k, boolean def) {
            if (!has(k)) return def;
            if (!(raw(k) instanceof Boolean)) throw new IllegalArgumentException(path + "." + k + " must be true or false");
            return (Boolean) raw(k);
        }

        public List<Object> list(String k) {
            Object v = required(k);
            if (!(v instanceof List)) throw new IllegalArgumentException(path + "." + k + " must be an array");
            @SuppressWarnings("unchecked")
            List<Object> list = (List<Object>) v;
            return list;
        }

        public Obj obj(String k) {
            return new Obj(required(k), path + "." + k);
        }

        /** @throws IllegalArgumentException if the object has a field that was never read */
        public void done() {
            for (Object k : map.keySet()) {
                if (!used.contains(k)) throw new IllegalArgumentException("unknown field " + path + "." + k);
            }
        }

        public static double toDouble(Object v, String where) {
            if (!(v instanceof Number)) throw new IllegalArgumentException(where + " must be a number");
            return ((Number) v).doubleValue();
        }

        public static long toLong(Object v, String where) {
            if (v instanceof Long) return (Long) v;
            if (v instanceof Double && (Double) v == Math.rint((Double) v) && Math.abs((Double) v) < 9e15) {
                return (long) (double) (Double) v;
            }
            throw new IllegalArgumentException(where + " must be a whole number");
        }

        public static int toInt(Object v, String where) {
            long l = toLong(v, where);
            if (l < Integer.MIN_VALUE || l > Integer.MAX_VALUE) throw new IllegalArgumentException(where + " is out of range");
            return (int) l;
        }
    }
}
