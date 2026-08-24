
const snakeToCamel = (str) => {
  return str.replace(/_([a-z])/g, (match, letter) => letter.toUpperCase());
};

const camelToSnake = (str) => {
  return str.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
};


const convertKeysToCamel = (obj) => {
  if (obj === null || obj === undefined) {
    return obj;
  }

  if (Array.isArray(obj)) {
    return obj.map(convertKeysToCamel);
  }

  if (typeof obj === "object" && obj.constructor === Object) {
    const converted = {};

    for (const [key, value] of Object.entries(obj)) {
      const camelKey = snakeToCamel(key);
      converted[camelKey] = convertKeysToCamel(value);
    }

    return converted;
  }

  return obj;
};

const convertKeysToSnake = (obj) => {
  if (obj === null || obj === undefined) {
    return obj;
  }

  if (Array.isArray(obj)) {
    return obj.map(convertKeysToSnake);
  }

  if (typeof obj === "object" && obj.constructor === Object) {
    const converted = {};

    for (const [key, value] of Object.entries(obj)) {
      const snakeKey = camelToSnake(key);
      converted[snakeKey] = convertKeysToSnake(value);
    }

    return converted;
  }

  return obj;
};

const convertModelToCamel = (instance) => {
  if (!instance) {
    return null;
  }

  const plainObject = instance.toJSON ? instance.toJSON() : instance;
  return convertKeysToCamel(plainObject);
};

const convertModelArrayToCamel = (instances) => {
  if (!Array.isArray(instances)) {
    return [];
  }

  return instances.map(convertModelToCamel);
};

module.exports = {
  snakeToCamel,
  camelToSnake,
  convertKeysToCamel,
  convertKeysToSnake,
  convertModelToCamel,
  convertModelArrayToCamel,
};
