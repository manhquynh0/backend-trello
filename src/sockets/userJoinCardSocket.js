import { boardRoomName, isUserInBoard } from './draggingSocket'

export const userJoinCardSocket = (socket) => {
  const currentUserId = socket.user?._id?.toString()

  socket.on('FE_USER_JOINED_CARD', async (data) => {
    const boardId = data?.updatedCard?.boardId?.toString() || data?.boardId?.toString()
    if (!boardId || !currentUserId) return
    const allowed = socket.rooms.has(boardRoomName(boardId)) || await isUserInBoard(currentUserId, boardId)
    if (!allowed) return
    socket.to(boardRoomName(boardId)).emit('BE_USER_JOINED_CARD', data)
  })
}
