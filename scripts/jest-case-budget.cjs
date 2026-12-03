// Jest expands parameterized cases before aggregating this result.
module.exports = (result) => {
  if (result.numTotalTests > 21) {
    throw new Error(`Mobile application test budget exceeded: ${result.numTotalTests} cases (limit 21).`);
  }
  return result;
};
