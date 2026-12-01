/**
 * 龙湖APP自动签到脚本 - 优化版
 *
 * 功能：
 * 1. 自动完成龙湖APP每日签到，获取积分
 * 2. 自动完成抽奖活动签到和抽奖
 * 兼容：Shadowrocket, Surge, Quantumult X, Loon
 *
 * 优化内容：
 * - 配置管理系统
 * - 改进错误处理和重试机制
 * - 优化日志系统
 * - 代码结构重构
<<<<<<< HEAD
 * - DEBUG_MODE / LOTTERY_ENABLED 支持通过 Loon 插件参数($argument)动态调整
 * - risktoken 从签到/抽奖请求头 x-lf-dxrisk-token 抓取并持久化
=======
 * - risktoken 改为从签到接口响应头 x-lf-dxrisk-token 自动获取
>>>>>>> 7c3018bc16942753d042f42ae7e0c6a33e955ae4
 */

// 配置常量
const CONFIG = {
    SCRIPT_NAME: '龙湖签到',
    TOKEN_KEY: 'longfor_token',
    RISK_TOKEN_KEY: 'longfor_risktoken',
    ACW_COOKIE_KEY: 'longfor_acw_cookie',
    ACW_COOKIE_DEFAULT: 'acw_tc=276077e817779125889622227e1c6f095814175d5ceef4e6644d143240dd2b',
<<<<<<< HEAD
    // 以下两项可被插件参数覆盖（见 parseArgument）
    DEBUG_MODE: false,
    LOTTERY_ENABLED: true,
    RETRY_COUNT: 3,
    RETRY_DELAY: 2000,
    REQUEST_TIMEOUT: 10000,
=======
    DEBUG_MODE: true,
    RETRY_COUNT: 3,
    RETRY_DELAY: 2000,
    REQUEST_TIMEOUT: 10000,
    // 抽奖流程开关（活动下线或报错时可置为 false）
    LOTTERY_ENABLED: true,
>>>>>>> 7c3018bc16942753d042f42ae7e0c6a33e955ae4

    // API 配置
    API: {
        SIGN_IN: "https://gw2c-hw-open.longfor.com/lmarketing-task-api-mvc-prod/openapi/task/v1/signature/clock",
        LOTTERY_SIGN: "https://gw2c-hw-open.longfor.com/llt-gateway-prod/api/v1/activity/auth/lottery/sign",
        LOTTERY_DRAW: "https://gw2c-hw-open.longfor.com/llt-gateway-prod/api/v1/activity/auth/lottery/click"
    },

    // 活动配置（易于更新）
    ACTIVITY: {
        SIGN_IN_NO: "11111111111736501868255956070000",
        SIGN_IN_MINI_APP_NO: "11111111111686241863606037740000",
        LOTTERY_COMPONENT: "CO11336N1003YDLZ",
        LOTTERY_ACTIVITY: "AP25S103D1UP0D95"
    },

    // 通用请求头
    COMMON_HEADERS: {
        'Accept': 'application/json, text/plain, */*',
        'Accept-Encoding': 'gzip, deflate, br',
        'Accept-Language': 'zh-CN,zh-Hans;q=0.9',
        'Content-Type': 'application/json',
        'Sec-Fetch-Dest': 'empty',
        'Sec-Fetch-Mode': 'cors',
        'Sec-Fetch-Site': 'same-site',
        'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 &MAIAWebKit_iOS_com.longfor.supera_1.18.2_202510130959_Default_3.2.4.9'
    }
}

// ===== 插件参数（Loon [Argument] -> script 的 argument= 传入） =====
// 兼容格式：Debug=false&Lottery=true 或 {"Debug":"false","Lottery":"true"}
function parseArgument() {
    const args = {}
    let raw = ''
    try {
        // $argument 在未传参的运行时中可能是未定义变量，必须用 typeof 保护
        raw = (typeof $argument !== 'undefined' && $argument) ? String($argument).trim() : ''
    } catch (e) {
        raw = ''
    }
    if (!raw) return args

    if (raw.charAt(0) === '{') {
        try {
            const obj = JSON.parse(raw)
            Object.keys(obj).forEach(k => { args[k.toLowerCase()] = obj[k] })
            return args
        } catch (e) {
            // 非合法 JSON，继续按 k=v&k=v 解析
        }
    }

    raw.split('&').forEach(item => {
        if (!item) return
        const idx = item.indexOf('=')
        const key = (idx < 0 ? item : item.slice(0, idx)).trim().toLowerCase()
        const val = idx < 0 ? '' : item.slice(idx + 1).trim()
        if (key) args[key] = val
    })
    return args
}

const ARGS = parseArgument()

function argBool(name, defaultValue) {
    if (!(name in ARGS)) return defaultValue
    const v = String(ARGS[name]).toLowerCase()
    return v === 'true' || v === '1' || v === 'yes' || v === 'on'
}

CONFIG.DEBUG_MODE = argBool('debug', CONFIG.DEBUG_MODE)
CONFIG.LOTTERY_ENABLED = argBool('lottery', CONFIG.LOTTERY_ENABLED)

// 工具函数
function log(message, level = 'INFO') {
    const timestamp = new Date().toLocaleTimeString()
    const prefix = CONFIG.DEBUG_MODE ? `[${timestamp}][${level}] ` : ''
    console.log(`${prefix}██ ${message}`)
}

function logError(message, error) {
    log(`${message}: ${error}`, 'ERROR')
}

function logDebug(message) {
    if (CONFIG.DEBUG_MODE) {
        log(message, 'DEBUG')
    }
}

function isEmpty(obj) {
    return typeof obj === "undefined" || obj === null || obj === "" || obj.length === 0
}

function getVal(key, defaultValue = '') {
    try {
        let value
        if (typeof $persistentStore !== 'undefined') {
            value = $persistentStore.read(key)
        } else if (typeof $prefs !== 'undefined') {
            value = $prefs.valueForKey(key)
        }
        return value || defaultValue
    } catch (e) {
        logError('获取存储值失败', e)
        return defaultValue
    }
}

function setVal(key, val) {
    try {
        if (typeof $persistentStore !== 'undefined') {
            return $persistentStore.write(val, key)
        } else if (typeof $prefs !== 'undefined') {
            return $prefs.setValueForKey(val, key)
        }
        return false
    } catch (e) {
        logError('设置存储值失败', e)
        return false
    }
}

function notify(subtitle, message, sound = '') {
    try {
        if (typeof $notification !== 'undefined') {
            $notification.post(CONFIG.SCRIPT_NAME, subtitle, message, sound)
        } else if (typeof $notify !== 'undefined') {
            $notify(CONFIG.SCRIPT_NAME, subtitle, message)
        } else {
            log(`通知: ${subtitle} - ${message}`)
        }
    } catch (e) {
        logError('发送通知失败', e)
    }
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms))
}

function validateToken(token) {
    return !isEmpty(token) && token.length > 10
}

function sanitizeToken(token) {
    return token ? `${token.substring(0, 10)}...` : '无效token'
}

// HTTP请求函数（带重试机制），resolve 出 { response, data }
async function httpPost(options, retryCount = CONFIG.RETRY_COUNT) {
    return new Promise((resolve, reject) => {
        const attemptRequest = (attempt) => {
            logDebug(`HTTP请求尝试 ${attempt}/${CONFIG.RETRY_COUNT}: ${options.url}`)

            const requestOptions = {
                ...options,
                timeout: CONFIG.REQUEST_TIMEOUT
            }

            const handleResponse = (error, response, data) => {
                if (error) {
                    logError(`请求失败 (尝试 ${attempt})`, error)
                    if (attempt < retryCount) {
                        log(`等待 ${CONFIG.RETRY_DELAY}ms 后重试...`)
                        setTimeout(() => attemptRequest(attempt + 1), CONFIG.RETRY_DELAY)
                    } else {
                        reject(new Error(`请求失败，已重试 ${retryCount} 次: ${error}`))
                    }
                } else {
                    logDebug(`请求成功: ${String(data).substring(0, 100)}...`)
                    resolve({ response, data })
                }
            }

            if (typeof $httpClient !== 'undefined') {
                $httpClient.post(requestOptions, handleResponse)
            } else if (typeof $task !== 'undefined') {
                requestOptions.method = "POST"
                $task.fetch(requestOptions).then(response => {
                    handleResponse(null, response, response.body)
                }, reason => handleResponse(reason.error, null, null))
            } else {
                reject(new Error("HTTP client not available"))
            }
        }

        attemptRequest(1)
    })
}

function isRequest() {
    return typeof $request !== "undefined"
}

function isMatch(obj, reg) {
    return !!(obj && obj?.method !== 'OPTIONS' && obj?.url && obj.url.match(reg))
}

// 获取请求/响应头（大小写不敏感）
function getHeader(headers, name) {
    if (!headers) return ''
    const target = String(name).toLowerCase()
    for (const key of Object.keys(headers)) {
        if (key.toLowerCase() === target) {
            return headers[key] || ''
        }
    }
    return ''
}

let doneCalled = false
function done(value = {}) {
    if (doneCalled) return
    doneCalled = true
    if (typeof $done !== 'undefined') {
        $done(value)
    }
}

// 创建请求头
function createHeaders(token, extraHeaders = {}) {
    return {
        ...CONFIG.COMMON_HEADERS,
        ...extraHeaders,
        'authtoken': token,
        'X-LF-UserToken': token,
        'token': token
    }
}

<<<<<<< HEAD
// 从 App 请求头抓取风控 token（x-lf-dxrisk-token）
function captureRiskToken() {
    const riskToken = String(getHeader($request.headers, 'x-lf-dxrisk-token') || '').trim()
    if (!riskToken) {
        logDebug('请求头未包含 x-lf-dxrisk-token')
        return
    }
=======
// 从签到响应头中同步 risktoken
function syncRiskToken(response) {
    const headers = (response && response.headers) ? response.headers : {}
    let riskToken = getHeader(headers, 'x-lf-dxrisk-token')
    if (!riskToken) {
        logDebug('响应头未返回 x-lf-dxrisk-token')
        return ''
    }
    riskToken = String(riskToken).trim()
>>>>>>> 7c3018bc16942753d042f42ae7e0c6a33e955ae4
    if (riskToken !== getVal(CONFIG.RISK_TOKEN_KEY)) {
        setVal(CONFIG.RISK_TOKEN_KEY, riskToken)
        log(`risktoken已更新: ${riskToken.substring(0, 12)}...`)
    } else {
        logDebug('risktoken未变化')
    }
<<<<<<< HEAD
=======
    return riskToken
>>>>>>> 7c3018bc16942753d042f42ae7e0c6a33e955ae4
}

// 抽奖签到 + 抽奖
async function doLotteryCheckIn() {
    const token = getVal(CONFIG.TOKEN_KEY)
    if (!validateToken(token)) {
        notify("抽奖签到失败", "请先打开龙湖APP登录获取token")
        log("抽奖签到失败: token无效")
        return
    }

    log(`开始执行抽奖签到，token: ${sanitizeToken(token)}`)

    try {
        const acw_cookie = getVal(CONFIG.ACW_COOKIE_KEY, CONFIG.ACW_COOKIE_DEFAULT)
        const riskToken = getVal(CONFIG.RISK_TOKEN_KEY)
        const extraHeaders = {
            'Cookie': acw_cookie,
            'Origin': 'https://llt.longfor.com',
            'Referer': 'https://llt.longfor.com/',
            'X-LF-DXRisk-Source': '2',
            'bucode': 'L00602',
            'channel': 'L0',
            'x-gaia-api-key': '2f9e3889-91d9-4684-8ff5-24d881438eaf'
<<<<<<< HEAD
        }
        if (riskToken) {
            extraHeaders['X-LF-DXRisk-Token'] = riskToken
        } else {
            log('本地暂无risktoken，抽奖请求将不携带风控头')
        }
        const headers = createHeaders(token, extraHeaders)
=======
        })
>>>>>>> 7c3018bc16942753d042f42ae7e0c6a33e955ae4

        const signInOptions = {
            url: CONFIG.API.LOTTERY_SIGN,
            headers: headers,
            body: JSON.stringify({
                "component_no": CONFIG.ACTIVITY.LOTTERY_COMPONENT,
                "activity_no": CONFIG.ACTIVITY.LOTTERY_ACTIVITY
            })
        }

        log("开始执行抽奖活动签到...")
        const signInResult = await httpPost(signInOptions)
        // 抽奖接口同样会下发新的 risktoken
        const newRiskToken = syncRiskToken(signInResult.response)
        if (newRiskToken) {
            headers['X-LF-DXRisk-Token'] = newRiskToken
        }

        const signInData = JSON.parse(signInResult.data)

        if (signInData.code === "0000") {
            log("抽奖活动签到成功，开始执行抽奖...")
            await performLottery(headers)
        } else if (signInData.code === "863036") {
            log("今日已签到，直接执行抽奖...")
            await performLottery(headers)
        } else {
            notify("抽奖签到异常", `返回码: ${signInData.code}, 消息: ${signInData.message || '未知错误'}`)
            log(`抽奖签到返回异常: ${signInResult.data}`)
        }
    } catch (error) {
        notify("抽奖签到失败", `签到请求失败: ${error.message}`)
        logError("抽奖签到失败", error)
    }
}

async function performLottery(headers) {
    const lotteryOptions = {
        url: CONFIG.API.LOTTERY_DRAW,
        headers: headers,
        body: JSON.stringify({
            "component_no": CONFIG.ACTIVITY.LOTTERY_COMPONENT,
            "activity_no": CONFIG.ACTIVITY.LOTTERY_ACTIVITY,
            "batch_no": ""
        })
    }

    try {
        log("开始执行抽奖...")
        const lotteryResult = await httpPost(lotteryOptions)
        syncRiskToken(lotteryResult.response)
        const lotteryData = JSON.parse(lotteryResult.data)

        if (lotteryData.code === "0000") {
            const prize = lotteryData.data?.prize_name || "未知奖品"
            notify("抽奖成功", `恭喜获得: ${prize}`, "bell")
            log(`抽奖成功，获得奖品: ${prize}`)
        } else if (lotteryData.code === "863033") {
            notify("抽奖提醒", "今日已抽奖，明天再来吧")
            log("今日已抽奖")
        } else {
            notify("抽奖异常", `返回码: ${lotteryData.code}, 消息: ${lotteryData.message || '未知错误'}`)
            log(`抽奖返回异常: ${lotteryResult.data}`)
        }
    } catch (error) {
        notify("抽奖失败", `抽奖请求失败: ${error.message}`)
        logError("抽奖失败", error)
    }
}

<<<<<<< HEAD
// 抓包阶段：账号 token / 风控 token
function handleCapture() {
    // 1. 账号 token（登录后个人中心接口）
    if (isMatch($request, /\/supera\/member\/api\/bff\/pages\/v\d+(?:_\d+)*\/v1\/user-info/)) {
        log('开始获取token')

        try {
            const headers = $request.headers
            const token = getHeader(headers, 'lmToken')

            if (!token) {
                notify("获取token失败", "请检查请求header中是否包含lmToken")
                logError("获取token失败", `所有header字段: ${JSON.stringify(headers)}`)
                return
            }

            const currentToken = getVal(CONFIG.TOKEN_KEY)
            if (!currentToken) {
                setVal(CONFIG.TOKEN_KEY, token)
                notify("首次获取token成功", `token: ${sanitizeToken(token)}`)
                log(`首次获取token成功: ${token}`)
            } else if (currentToken !== token) {
                setVal(CONFIG.TOKEN_KEY, token)
                notify("token已更新", `新token: ${sanitizeToken(token)}`)
                log(`token已更新: ${token}`)
            } else {
                logDebug(`token未变化: ${sanitizeToken(token)}`)
            }
        } catch (error) {
            notify("获取token失败", `处理token时出错: ${error.message}`)
            logError("获取token失败", error)
        }
        return
    }

    // 2. 风控 token（签到 / 抽奖接口的请求头）
    if (isMatch($request, /\/signature\/clock|\/lottery\/(sign|click)/)) {
        log('开始获取risktoken')
        try {
            captureRiskToken()
        } catch (error) {
            logError('获取risktoken失败', error)
        }
=======
// 抓包阶段：获取账号 token
function getToken() {
    if (!isMatch($request, /\/supera\/member\/api\/bff\/pages\/v\d+(?:_\d+)*\/v1\/user-info/)) {
        return
    }

    log('开始获取token')

    try {
        const headers = $request.headers
        const token = getHeader(headers, 'lmToken')

        if (!token) {
            notify("获取token失败", "请检查请求header中是否包含lmToken")
            logError("获取token失败", `所有header字段: ${JSON.stringify(headers)}`)
            return
        }

        const currentToken = getVal(CONFIG.TOKEN_KEY)
        if (!currentToken) {
            setVal(CONFIG.TOKEN_KEY, token)
            notify("首次获取token成功", `token: ${sanitizeToken(token)}`)
            log(`首次获取token成功: ${token}`)
        } else if (currentToken !== token) {
            setVal(CONFIG.TOKEN_KEY, token)
            notify("token已更新", `新token: ${sanitizeToken(token)}`)
            log(`token已更新: ${token}`)
        } else {
            logDebug(`token未变化: ${sanitizeToken(token)}`)
        }
    } catch (error) {
        notify("获取token失败", `处理token时出错: ${error.message}`)
        logError("获取token失败", error)
>>>>>>> 7c3018bc16942753d042f42ae7e0c6a33e955ae4
    }
}

async function doSignIn(_activityNo = CONFIG.ACTIVITY.SIGN_IN_NO) {
    const token = getVal(CONFIG.TOKEN_KEY)
    if (!validateToken(token)) {
        notify("签到失败", "请先打开龙湖APP登录获取token")
        log("签到失败: token无效")
        return false
    }

    const risktoken = getVal(CONFIG.RISK_TOKEN_KEY)
    const acw_cookie = getVal(CONFIG.ACW_COOKIE_KEY, CONFIG.ACW_COOKIE_DEFAULT)

    log(`开始执行签到(${_activityNo})，token: ${sanitizeToken(token)}`)

    try {
        const extraHeaders = {
            'Content-Type': 'application/json;charset=UTF-8',
            'Cookie': acw_cookie,
            'Origin': 'https://longzhu.longfor.com',
            'Referer': 'https://longzhu.longfor.com/',
            'X-GAIA-API-KEY': 'c06753f1-3e68-437d-b592-b94656ea5517',
            'X-LF-Bu-Code': 'C20400',
            'X-LF-Channel': 'C2',
            'X-LF-DXRisk-Captcha-Token': 'undefined',
            'X-LF-DXRisk-Source': '2'
        }
<<<<<<< HEAD
        // risktoken 由 App 请求头抓取，首次运行可能还没有，先不携带
        if (risktoken) {
            extraHeaders['X-LF-DXRisk-Token'] = risktoken
        } else {
            log('本地暂无risktoken（请先打开龙湖APP触发一次签到请求），本次不携带风控头')
=======
        // 首次运行时可能还没有 risktoken，先不携带，等响应头下发
        if (risktoken) {
            extraHeaders['X-LF-DXRisk-Token'] = risktoken
        } else {
            log('本地暂无risktoken，本次请求将不携带，等待响应头下发')
>>>>>>> 7c3018bc16942753d042f42ae7e0c6a33e955ae4
        }

        const options = {
            url: CONFIG.API.SIGN_IN,
            headers: createHeaders(token, extraHeaders),
            body: JSON.stringify({ "activity_no": _activityNo })
        }

        const result = await httpPost(options)

        // 关键：risktoken 从签到接口响应头 x-lf-dxrisk-token 获取并持久化
        syncRiskToken(result.response)

        const data = JSON.parse(result.data)

        if (data.code === 200 || data.code === "0000") {
            notify("签到成功", `签到完成: ${data.message || '获得积分'}`)
            log(`签到成功: ${result.data}`)
            return true
        } else {
            notify("签到异常", `返回码: ${data.code}, 消息: ${data.message || '未知错误'}`)
            log(`签到返回异常: ${result.data}`)
            return false
        }
    } catch (error) {
        notify("签到失败", `请求失败: ${error.message}`)
        logError("签到失败", error)
        return false
    }
}

// 主执行逻辑
if (isRequest()) {
<<<<<<< HEAD
    // 抓包阶段：获取账号 token / 风控 token
    handleCapture()
=======
    // 抓包阶段：获取账号 token
    getToken()
>>>>>>> 7c3018bc16942753d042f42ae7e0c6a33e955ae4
    done()
} else {
    // 定时任务阶段：执行签到和抽奖
    (async () => {
        try {
            const token = getVal(CONFIG.TOKEN_KEY)
            if (!validateToken(token)) {
                notify("请先获取token", "请打开龙湖APP登录")
                log("请先打开龙湖APP登录获取token")
                return
            }

            log(`开始执行签到和抽奖，token: ${sanitizeToken(token)}`)

<<<<<<< HEAD
            // 1. 常规签到
=======
            // 1. 常规签到（同时刷新 risktoken）
>>>>>>> 7c3018bc16942753d042f42ae7e0c6a33e955ae4
            await doSignIn()
            await sleep(1000)

            // 2. 抽奖活动签到 + 抽奖
            if (CONFIG.LOTTERY_ENABLED) {
                await doLotteryCheckIn()
            } else {
<<<<<<< HEAD
                log("抽奖流程已关闭(LotteryEnabled=false)")
=======
                log("抽奖流程已关闭(LOTTERY_ENABLED=false)")
>>>>>>> 7c3018bc16942753d042f42ae7e0c6a33e955ae4
            }

            await sleep(Math.random() * 5000 + 3000)

            // 3. 小程序签到
            const signInAppRes = await doSignIn(CONFIG.ACTIVITY.SIGN_IN_MINI_APP_NO)
            log(`小程序签到：${signInAppRes ? "成功" : "失败"}`)

        } catch (error) {
            notify("执行失败", `脚本执行出错: ${error.message}`)
            logError("脚本执行失败", error)
        } finally {
            done()
        }
    })()
}
