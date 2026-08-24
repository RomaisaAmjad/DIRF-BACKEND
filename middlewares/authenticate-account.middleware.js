const { UnauthorizedError } = require("../errors/error-classes");
const { verifyToken } = require("../utils/jwt.util");

const authenticateUser = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw new UnauthorizedError("No token provided");
    }
    const token = authHeader.split(" ")[1];
    if (!token) {
      throw new UnauthorizedError("Invalid token format");
    }

    const decodedToken = verifyToken(token);

    req.user = {
      user_id: decodedToken.user_id,
      email: decodedToken.email,
      role: decodedToken.role,
    };

    next();
  } catch (error) {
    next(new UnauthorizedError(error.message));
  }
};

module.exports = {
  authenticateUser,
};
