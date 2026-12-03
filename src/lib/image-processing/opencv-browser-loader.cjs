// The pinned OpenCV build uses Embind to generate function names and indirect
// call wrappers. Use equivalent closures so the browser worker can run without
// enabling dynamic JavaScript execution in the content security policy.
module.exports = function patchOpenCV(source) {
  const named = /function createNamedFunction\(name,body\)\{[\s\S]*?(?=function extendError)/;
  const indirect = 'return new Function("dynCall","rawFunction",body)(dynCall,rawFunction)';
  const bindingInvoker = /function craftInvokerFunction\(humanName,argTypes,classType,cppInvokerFunc,cppTargetFunc\)\{[\s\S]*?(?=function heap32VectorToArray)/;
  const methodCaller = /function __emval_get_method_caller\(argCount,argTypes\)\{[\s\S]*?(?=function __emval_get_property)/;
  if (!named.test(source) || !source.includes(indirect) || !bindingInvoker.test(source) || !methodCaller.test(source)) {
    throw new Error("Review the OpenCV browser patch for this package version.");
  }

  const patched = source
    .replace(named, 'function createNamedFunction(name,body){return Object.defineProperty(function(){"use strict";return body.apply(this,arguments)},"name",{value:makeLegalFunctionName(name),configurable:true})}')
    .replace(indirect, 'return function(){return dynCall(rawFunction,...arguments)}')
    .replace(bindingInvoker, `function craftInvokerFunction(humanName, argTypes, classType, cppInvokerFunc, cppTargetFunc) {
      if (argTypes.length < 2) throwBindingError("Missing Embind return or receiver type.");
      const argumentTypes = argTypes.slice(2);
      const receiverType = classType !== null ? argTypes[1] : null;
      const needsDestructorStack = argTypes.slice(1).some(type => type !== null && type.destructorFunction === undefined);
      return createNamedFunction(humanName, function (...args) {
        if (args.length !== argumentTypes.length) {
          throwBindingError(humanName + " expects " + argumentTypes.length + " arguments, received " + args.length);
        }
        const destructors = needsDestructorStack ? [] : null;
        const types = receiverType ? [receiverType].concat(argumentTypes) : argumentTypes;
        const values = receiverType ? [this].concat(args) : args;
        const wired = types.map((type, index) => type.toWireType(destructors, values[index]));
        const result = cppInvokerFunc(cppTargetFunc, ...wired);
        if (destructors) runDestructors(destructors);
        else types.forEach((type, index) => {
          if (type.destructorFunction !== null) type.destructorFunction(wired[index]);
        });
        if (argTypes[0].name !== "void") return argTypes[0].fromWireType(result);
      });
    }`)
    .replace(methodCaller, `function __emval_get_method_caller(argCount, argTypes) {
      const [returnType, ...argumentTypes] = __emval_lookupTypes(argCount, argTypes);
      return __emval_addMethodCaller(function (handle, name, destructors, address) {
        const args = argumentTypes.map(type => {
          const value = type.readValueFromPointer(address);
          address += type.argPackAdvance;
          return value;
        });
        const result = handle[name](...args);
        argumentTypes.forEach((type, index) => {
          if (type.deleteObject) type.deleteObject(args[index]);
        });
        if (!returnType.isVoid) return returnType.toWireType(destructors, result);
      });
    }`)
    // The browser worker has no Node.js modules. Eliminate these unreachable
    // references so Turbopack doesn't try to resolve them in the browser graph.
    .replace(/require\("(?:fs|path|crypto)"\)/g, "(void 0)");

  if (/\bnew Function\b|\bnew_\(Function\b/.test(patched)) {
    throw new Error("OpenCV still contains dynamic JavaScript execution.");
  }
  return patched;
};
