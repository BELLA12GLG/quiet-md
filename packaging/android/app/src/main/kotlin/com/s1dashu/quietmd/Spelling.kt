package com.s1dashu.quietmd

import android.content.Context
import android.os.Handler
import android.os.HandlerThread
import android.view.textservice.SentenceSuggestionsInfo
import android.view.textservice.SpellCheckerSession
import android.view.textservice.SuggestionsInfo
import android.view.textservice.TextInfo
import android.view.textservice.TextServicesManager
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * 拼写检查 (src/spelling/android.rs): guarded against OEM ROM exceptions and main-thread stalls.
 */
object Spelling {
    private val thread = HandlerThread("quiet-spelling").apply { start() }
    private val handler = Handler(thread.looper)
    private var session: SpellCheckerSession? = null
    @Volatile private var cachedAvailable: Boolean? = null
    private var cookie = 0
    @Volatile private var waiting: Pair<Int, CountDownLatch>? = null
    @Volatile private var answer: Array<SentenceSuggestionsInfo?>? = null

    private val listener = object : SpellCheckerSession.SpellCheckerSessionListener {
        override fun onGetSuggestions(results: Array<SuggestionsInfo>?) {}
        override fun onGetSentenceSuggestions(results: Array<SentenceSuggestionsInfo?>?) {
            try {
                val (c, latch) = waiting ?: return
                val stale = results.orEmpty().any { s ->
                    s != null && (0 until s.suggestionsCount).any { s.getSuggestionsInfoAt(it).cookie != c }
                }
                if (stale) return
                answer = results
                latch.countDown()
            } catch (_: Throwable) {
                waiting?.second?.countDown()
            }
        }
    }

    private fun <T> onThread(timeoutMs: Long, f: () -> T): T? {
        val done = CountDownLatch(1)
        var out: T? = null
        handler.post {
            out = try { f() } catch (_: Throwable) { null }
            done.countDown()
        }
        return if (done.await(timeoutMs, TimeUnit.MILLISECONDS)) out else null
    }

    private fun open(ctx: Context): SpellCheckerSession? {
        session?.let { return it }
        return try {
            val tsm = ctx.getSystemService(Context.TEXT_SERVICES_MANAGER_SERVICE) as? TextServicesManager ?: return null
            session = tsm.newSpellCheckerSession(null, null, listener, true)
            session
        } catch (_: Throwable) {
            null
        }
    }

    fun available(ctx: Context): Boolean {
        cachedAvailable?.let { return it }
        val ok = onThread(500) { open(ctx) != null } ?: false
        cachedAvailable = ok
        return ok
    }

    @Synchronized fun check(ctx: Context, text: String): Array<String> {
        return try {
            val latch = CountDownLatch(1)
            answer = null
            val c = ++cookie
            waiting = c to latch
            val sent = onThread(1000) {
                open(ctx)?.getSentenceSuggestions(arrayOf(TextInfo(text, c, c)), 5) != null
            } ?: false
            if (!sent || !latch.await(2000, TimeUnit.MILLISECONDS)) {
                waiting = null
                return emptyArray()
            }
            waiting = null
            val out = ArrayList<String>()
            for (s in answer.orEmpty()) {
                if (s == null) continue
                for (i in 0 until s.suggestionsCount) {
                    val info = s.getSuggestionsInfoAt(i)
                    val a = info.suggestionsAttributes
                    if (a and SuggestionsInfo.RESULT_ATTR_LOOKS_LIKE_TYPO == 0 || a and SuggestionsInfo.RESULT_ATTR_IN_THE_DICTIONARY != 0) continue
                    if (s.getOffsetAt(i) < 0 || s.getLengthAt(i) <= 0) continue
                    val guesses = (0 until maxOf(info.suggestionsCount, 0)).map { info.getSuggestionAt(it) }
                    out.add((listOf(s.getOffsetAt(i).toString(), s.getLengthAt(i).toString()) + guesses).joinToString("\t"))
                }
            }
            out.toTypedArray()
        } catch (_: Throwable) {
            waiting = null
            emptyArray()
        }
    }
}
