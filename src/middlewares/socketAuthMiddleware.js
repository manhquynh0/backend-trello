import { JwtProvider } from '~/providers/JwtProvider'

const parseCookies = (cookieHeader = '') => {
  const cookies = {}
  cookieHeader.split(';').forEach((pair) => {
    const idx = pair.indexOf('=')
    if (idx === -1) return
    const key = pair.slice(0, idx).trim()
    const val = pair.slice(idx + 1).trim()
    if (key) {
      cookies[key] = decodeURIComponent(val)
    }
  })
  return cookies
}

export const socketAuthMiddleware = async (socket, next) => {
  try {
    const cookies = parseCookies(socket.handshake?.headers?.cookie || '')
    const token = cookies.accessToken || socket.handshake?.auth?.token
    if (!token) {
      return next(new Error('Unauthorized: missing accessToken'))
    }
    const decoded = await JwtProvider.verifyToken(token, process.env.ACCESS_SECRET_SIGNATURE)
    if (!decoded?._id) {
      return next(new Error('Unauthorized: invalid token payload'))
    }
    socket.user = decoded
    next()
  } catch (error) {
    next(new Error('Unauthorized: invalid or expired token'))
  }
}
