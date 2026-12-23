import { ObjectId } from 'mongodb'
import { boardModel } from '~/models/boardModel'

export const boardRoomName = (boardId) => `board:${boardId}`

export const isUserInBoard = async (userId, boardId) => {
  if (!userId || !boardId || !ObjectId.isValid(boardId.toString())) return false
  const board = await boardModel.findOneById(boardId)
  if (!board || board._destroy) return false
  const uid = userId.toString()
  const owners = (board.ownerIds || []).map(id => id.toString())
  const members = (board.memberIds || []).map(id => id.toString())
  return owners.includes(uid) || members.includes(uid)
}

export const draggingSocket = (socket) => {
  const userId = socket.user?._id?.toString()

  // Chỉ thành viên của board mới được phép vào room board
  socket.on('FE_JOIN_BOARD', async (boardId, ack) => {
    try {
      const allowed = await isUserInBoard(userId, boardId)
      if (!allowed) {
        if (typeof ack === 'function') ack({ ok: false, message: 'Forbidden' })
        return
      }
      socket.join(boardRoomName(boardId))
      if (typeof ack === 'function') ack({ ok: true })
    } catch {
      if (typeof ack === 'function') ack({ ok: false, message: 'Error joining board' })
    }
  })

  socket.on('FE_LEAVE_BOARD', (boardId) => {
    if (!boardId) return
    socket.leave(boardRoomName(boardId))
  })

  socket.on('FE_DRAG_CARD', (data) => {
    const boardId = data?.boardId?.toString()
    if (!boardId || !socket.rooms.has(boardRoomName(boardId))) return
    socket.to(boardRoomName(boardId)).emit('BE_DRAG_CARD', data)
  })

  socket.on('FE_DRAG_COLUMN', (data) => {
    const boardId = data?.boardId?.toString()
    if (!boardId || !socket.rooms.has(boardRoomName(boardId))) return
    socket.to(boardRoomName(boardId)).emit('BE_DRAG_COLUMN', data)
  })
}
