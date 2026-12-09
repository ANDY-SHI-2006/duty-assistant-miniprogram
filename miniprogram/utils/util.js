const formatNumber = n => {
  n = n.toString()
  return n[1] ? n : '0' + n
}

const formatTime = date => {
  if (!date) return ''
  if (typeof date === 'string') date = new Date(date)
  if (!(date instanceof Date)) date = new Date(date)
  const year = date.getFullYear()
  const month = formatNumber(date.getMonth() + 1)
  const day = formatNumber(date.getDate())
  const hour = formatNumber(date.getHours())
  const minute = formatNumber(date.getMinutes())
  return `${year}-${month}-${day} ${hour}:${minute}`
}

module.exports = {
  formatTime
}
