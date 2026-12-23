/* eslint-disable no-console */
import createApp from './app'
import { corsOptions } from '~/config/cors'
import { Connect_DB } from '~/config/database'
import 'dotenv/config'
import http from 'http'
import { Server } from 'socket.io'
import { socketAuthMiddleware } from '~/middlewares/socketAuthMiddleware'
import { inviteUserToBoardSocket, userRoomName } from '~/sockets/inviteUserToBoardSocket'
import { userJoinCardSocket } from '~/sockets/userJoinCardSocket'
import { draggingSocket } from '~/sockets/draggingSocket'
import { CONNECT_REDIS } from '~/config/redis'
import { startReminderScheduler, stopReminderScheduler } from '~/providers/ReminderScheduler'

const START_SERVER = () => {
  const httpServer = http.createServer(createApp)
  const io = new Server(httpServer, {
    cors: corsOptions
  })

  // Xác thực JWT từ httpOnly cookie cho mọi kết nối Socket.IO
  io.use(socketAuthMiddleware)

  io.on('connection', (socket) => {
    const userId = socket.user?._id?.toString()
    if (userId) {
      socket.join(userRoomName(userId))
    }
    console.log('Authenticated user connected:', socket.id, userId)
    inviteUserToBoardSocket(socket)
    userJoinCardSocket(socket)
    draggingSocket(socket)
  })

  // Khởi động lịch nhắc hạn email + tự động hóa quá hạn
  startReminderScheduler(io)

  process.once('SIGINT', () => stopReminderScheduler())
  process.once('SIGTERM', () => stopReminderScheduler())

  httpServer.listen(process.env.APP_PORT, () => {
    console.log(`Server is running on http://${process.env.APP_HOST}:${process.env.APP_PORT}`)
  })
}

Connect_DB()
  .then(() => console.log('Connected to MongoDb Cloud Atlas !'))
  .then(() => CONNECT_REDIS())
  .then(() => START_SERVER())
  .catch((error) => {
    console.log(error)
    process.exit(0)
  })
