const functions = new Set([
    "ArrowFunctionExpression",
    "FunctionDeclaration",
    "FunctionExpression",
]);
const blocks = new Set([
    "BlockStatement",
    "CatchClause",
    "ClassBody",
    "ForInStatement",
    "ForOfStatement",
    "ForStatement",
    "StaticBlock",
    "SwitchStatement",
    "TSModuleBlock",
]);

function scope(parent, variableScope = false) {
    return { parent, bindings: new Map(), variableScope };
}

function declare(pattern, owner, initializer = null) {
    switch (pattern?.type) {
        case "Identifier":
            owner.bindings.set(pattern.name, initializer);
            break;
        case "AssignmentPattern":
            declare(pattern.left, owner);
            break;
        case "RestElement":
            declare(pattern.argument, owner);
            break;
        case "ArrayPattern":
            for (const element of pattern.elements) declare(element, owner);
            break;
        case "ObjectPattern":
            for (const property of pattern.properties)
                declare(property.value ?? property.argument, owner);
            break;
        case "TSParameterProperty":
            declare(pattern.parameter, owner);
            break;
    }
}

export function collectScopes(tree) {
    const owners = new WeakMap();

    function visit(node, owner, parent) {
        if (!node || typeof node !== "object") return;
        if (Array.isArray(node)) {
            for (const child of node) visit(child, owner, parent);
            return;
        }
        if (typeof node.type !== "string") return;
        const parentScope = owner;

        if (
            node.type === "FunctionDeclaration" ||
            node.type === "ClassDeclaration"
        )
            declare(node.id, owner);

        if (functions.has(node.type)) {
            owner = scope(owner);
            declare(node.id, owner);
            for (const parameter of node.params) declare(parameter, owner);
        } else if (node.type === "ClassExpression") {
            owner = scope(owner);
            declare(node.id, owner);
        } else if (blocks.has(node.type)) {
            const ownsVariables =
                node.type === "StaticBlock" ||
                node.type === "TSModuleBlock" ||
                (parent?.body === node && functions.has(parent.type));
            owner = scope(owner, ownsVariables);
            if (node.type === "CatchClause") declare(node.param, owner);
        }

        if (node.type === "VariableDeclaration") {
            let target = owner;
            if (node.kind === "var")
                while (!target.variableScope) target = target.parent;
            for (const declaration of node.declarations) {
                // Mutable variables still shadow outer constants.
                declare(
                    declaration.id,
                    target,
                    node.kind === "const" ? declaration.init : null,
                );
            }
        }
        if (node.type === "ImportDeclaration" && node.importKind !== "type")
            for (const specifier of node.specifiers)
                if (specifier.importKind !== "type")
                    declare(specifier.local, owner);

        owners.set(node, owner);
        for (const value of Object.values(node))
            visit(
                value,
                node.type === "SwitchStatement" && value === node.discriminant
                    ? parentScope
                    : owner,
                node,
            );
    }

    visit(tree, scope(null, true));
    return owners;
}

export function findInitializer(owners, identifier) {
    for (let owner = owners.get(identifier); owner; owner = owner.parent) {
        if (owner.bindings.has(identifier.name))
            return owner.bindings.get(identifier.name);
    }
    return null;
}
