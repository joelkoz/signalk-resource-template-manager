// Evaluates the server's unit-conversion formulas (mathjs syntax) without
// executing code: numbers, the variable `value`, + - * / ^, unary minus and
// parentheses. Anything else (the duration formatters, other identifiers) is
// refused, and the caller falls back to the base unit.

type Node = (value: number) => number

class Parser {
  private pos = 0
  constructor(private readonly src: string) {}

  parse(): Node {
    const node = this.expr()
    this.skip()
    if (this.pos !== this.src.length) throw new Error('trailing input')
    return node
  }

  private skip(): void {
    while (this.pos < this.src.length && /\s/.test(this.src[this.pos])) this.pos++
  }

  private peek(): string {
    this.skip()
    return this.src[this.pos] ?? ''
  }

  // expr := term (('+' | '-') term)*
  private expr(): Node {
    let left = this.term()
    for (let op = this.peek(); op === '+' || op === '-'; op = this.peek()) {
      this.pos++
      const l = left
      const r = this.term()
      left = op === '+' ? (v) => l(v) + r(v) : (v) => l(v) - r(v)
    }
    return left
  }

  // term := unary (('*' | '/') unary)*
  private term(): Node {
    let left = this.unary()
    for (let op = this.peek(); op === '*' || op === '/'; op = this.peek()) {
      this.pos++
      if (this.src[this.pos] === '*') throw new Error('** is not supported')
      const l = left
      const r = this.unary()
      left = op === '*' ? (v) => l(v) * r(v) : (v) => l(v) / r(v)
    }
    return left
  }

  // unary := ('-' | '+') unary | power   (as in mathjs, -2^2 = -4)
  private unary(): Node {
    const op = this.peek()
    if (op === '-' || op === '+') {
      this.pos++
      const operand = this.unary()
      return op === '-' ? (v) => -operand(v) : operand
    }
    return this.power()
  }

  // power := primary ('^' unary)?   (right-associative)
  private power(): Node {
    const base = this.primary()
    if (this.peek() === '^') {
      this.pos++
      const exponent = this.unary()
      return (v) => Math.pow(base(v), exponent(v))
    }
    return base
  }

  private primary(): Node {
    const c = this.peek()
    if (c === '(') {
      this.pos++
      const inner = this.expr()
      if (this.peek() !== ')') throw new Error('missing )')
      this.pos++
      return inner
    }
    const rest = this.src.slice(this.pos)
    const num = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(rest)
    if (num) {
      this.pos += num[0].length
      const n = Number(num[0])
      return () => n
    }
    const ident = /^[A-Za-z_$][A-Za-z0-9_$]*/.exec(rest)
    if (ident && ident[0] === 'value') {
      this.pos += ident[0].length
      return (v) => v
    }
    throw new Error(`unexpected input at ${this.pos}`)
  }
}

/** A function for the formula, or null when it is not plain arithmetic. */
export function compileFormula(src: string): ((value: number) => number) | null {
  if (typeof src !== 'string' || src.trim() === '') return null
  try {
    return new Parser(src).parse()
  } catch {
    return null
  }
}
