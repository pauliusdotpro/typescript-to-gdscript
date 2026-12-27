p='tsc/internal/checker/checker.go'
s=open(p,encoding='utf-8',newline='').read()
nl='\r\n' if '\r\n' in s else '\n'
s=s.replace('\r\n','\n')
a='''	switch operator {
	case ast.KindAsteriskToken, ast.KindAsteriskAsteriskToken, ast.KindAsteriskEqualsToken, ast.KindAsteriskAsteriskEqualsToken,
'''
assert s.count(a)==1
s=s.replace(a,'''	if name := overloadableOperators[operator]; name != "" && (leftType.flags|rightType.flags)&TypeFlagsObject != 0 && !IsTypeAny(leftType) && !IsTypeAny(rightType) {
		if resultType := c.getOperatorOverloadType(name, c.checkNonNullType(leftType, left), c.checkNonNullType(rightType, right), errorNode); resultType != nil {
			c.checkAssignmentOperator(left, operator, right, leftType, resultType)
			return resultType
		}
	}
'''+a)
b='''func (c *Checker) checkBinaryLikeExpression('''
s=s.replace(b,'''var overloadableOperators = map[ast.Kind]string{
	ast.KindPlusToken: "+", ast.KindPlusEqualsToken: "+", ast.KindMinusToken: "-", ast.KindMinusEqualsToken: "-",
	ast.KindAsteriskToken: "*", ast.KindAsteriskEqualsToken: "*", ast.KindSlashToken: "/", ast.KindSlashEqualsToken: "/",
	ast.KindPercentToken: "%", ast.KindPercentEqualsToken: "%",
}

// getOperatorOverloadType asks the global `type OperatorOverload<Op, L, R>` for the result of an operator
// on objects. `never`, or no such type, leaves the operator to the rules of JavaScript.
func (c *Checker) getOperatorOverloadType(operator string, left *Type, right *Type, node *ast.Node) *Type {
	symbol := c.getGlobalTypeAliasSymbol("OperatorOverload", 3, false /*reportErrors*/)
	if symbol == nil {
		return nil
	}
	result := c.getTypeAliasInstantiation(symbol, []*Type{c.getStringLiteralType(operator), c.getRegularTypeOfLiteralType(left), c.getRegularTypeOfLiteralType(right)}, nil)
	if result.flags&TypeFlagsNever != 0 {
		return nil
	}
	if result.flags&TypeFlagsUnion != 0 && node != nil && ast.IsExpressionNode(node) {
		if wanted := c.getContextualType(node, ContextFlagsNone); wanted != nil {
			if fitting := c.filterType(result, func(t *Type) bool { return c.isTypeAssignableTo(t, wanted) }); fitting.flags&TypeFlagsNever == 0 {
				return fitting
			}
		}
	}
	return result
}

'''+b,1)
u='''	switch expr.Operator {
	case ast.KindPlusToken, ast.KindMinusToken, ast.KindTildeToken:
'''
assert s.count(u)==1
s=s.replace(u,'''	if expr.Operator == ast.KindMinusToken && operandType.flags&TypeFlagsObject != 0 {
		if resultType := c.getOperatorOverloadType("unary-", operandType, c.undefinedType, node); resultType != nil {
			return resultType
		}
	}
'''+u)
open(p,'w',encoding='utf-8',newline='').write(s.replace('\n',nl))
