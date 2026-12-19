package com.rupeeflow.expensetracker.util

import com.rupeeflow.expensetracker.data.ExpenseCategory
import com.rupeeflow.expensetracker.data.ExpenseEntity
import java.text.NumberFormat
import java.time.LocalDate
import java.util.Locale

private val indianLocale = Locale("en", "IN")

fun formatINR(amount: Double): String {
    val hasPaise = kotlin.math.abs(amount % 1.0) > 0.001
    val fmt = NumberFormat.getCurrencyInstance(indianLocale).apply {
        minimumFractionDigits = if (hasPaise) 2 else 0
        maximumFractionDigits = if (hasPaise) 2 else 0
    }
    return fmt.format(amount).replace("INR", "₹").trim()
}

fun formatCsv(expenses: List<ExpenseEntity>): String {
    val sb = StringBuilder("date,category,amount,note\n")
    expenses.forEach { e ->
        val safeNote = if (e.note.contains(',') || e.note.contains('"') || e.note.contains('\n')) {
            "\"${e.note.replace("\"", "\"\"")}\""
        } else {
            e.note
        }
        sb.append("${e.localDate},${e.category},${e.amount},$safeNote\n")
    }
    return sb.toString()
}

fun parseCsv(csvText: String): List<ExpenseEntity> {
    val lines = csvText.removePrefix("\uFEFF").lines().filter { it.isNotBlank() }
    if (lines.isEmpty()) return emptyList()
    val startIdx = if (lines.first().lowercase().contains("date")) 1 else 0
    return lines.drop(startIdx).mapNotNull { line ->
        val cols = parseCsvLine(line)
        if (cols.size < 3) return@mapNotNull null
        val date = runCatching { LocalDate.parse(cols[0].trim()) }.getOrNull() ?: return@mapNotNull null
        val amount = cols[2].replace("₹", "").replace(",", "").trim().toDoubleOrNull()
            ?: return@mapNotNull null
        if (amount <= 0) return@mapNotNull null
        val cat = ExpenseCategory.fromLabel(cols[1])
        val note = cols.getOrNull(3)?.trim().orEmpty()
        ExpenseEntity(
            amount = amount,
            category = cat.label,
            note = note,
            dateEpochDay = date.toEpochDay()
        )
    }
}

private fun parseCsvLine(line: String): List<String> {
    val result = mutableListOf<String>()
    val cur = StringBuilder()
    var inQuotes = false
    var i = 0
    while (i < line.length) {
        val ch = line[i]
        when {
            inQuotes && ch == '"' && i + 1 < line.length && line[i + 1] == '"' -> {
                cur.append('"'); i++
            }
            ch == '"' -> inQuotes = !inQuotes
            ch == ',' && !inQuotes -> {
                result.add(cur.toString()); cur.clear()
            }
            else -> cur.append(ch)
        }
        i++
    }
    result.add(cur.toString())
    return result
}
