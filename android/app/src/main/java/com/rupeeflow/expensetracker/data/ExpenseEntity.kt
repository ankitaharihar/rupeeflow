package com.rupeeflow.expensetracker.data

import androidx.compose.ui.graphics.Color
import androidx.room.Entity
import androidx.room.PrimaryKey
import java.time.LocalDate

enum class ExpenseCategory(val label: String, val colorHex: Long) {
    Food("Food", 0xFFEA580C),
    Transport("Transport", 0xFF0284C7),
    Shopping("Shopping", 0xFF9333EA),
    Bills("Bills", 0xFFC2185B),
    Health("Health", 0xFF15803D),
    Fun("Fun", 0xFFCA8A04),
    Education("Education", 0xFF3949AB),
    Other("Other", 0xFF475569);

    val color: Color get() = Color(colorHex)

    companion object {
        fun fromLabel(raw: String): ExpenseCategory =
            entries.firstOrNull { it.label.equals(raw.trim(), ignoreCase = true) } ?: Other
    }
}

@Entity(tableName = "expenses")
data class ExpenseEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val amount: Double,
    val category: String,
    val note: String = "",
    val dateEpochDay: Long = LocalDate.now().toEpochDay(),
    val createdAt: Long = System.currentTimeMillis()
) {
    val categoryEnum: ExpenseCategory get() = ExpenseCategory.fromLabel(category)
    val localDate: LocalDate get() = LocalDate.ofEpochDay(dateEpochDay)
}
