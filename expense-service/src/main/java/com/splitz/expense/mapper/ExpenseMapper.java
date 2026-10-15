package com.splitz.expense.mapper;

import com.splitz.expense.dto.ExpenseDTO;
import com.splitz.expense.dto.UpdateExpenseRequest;
import com.splitz.expense.model.Expense;
import org.mapstruct.BeanMapping;
import org.mapstruct.InjectionStrategy;
import org.mapstruct.Mapper;
import org.mapstruct.Mapping;
import org.mapstruct.MappingTarget;
import org.mapstruct.NullValuePropertyMappingStrategy;

@Mapper(
    componentModel = "spring",
    injectionStrategy = InjectionStrategy.CONSTRUCTOR,
    uses = {ExpenseSplitMapper.class})
public interface ExpenseMapper {

  @Mapping(source = "group.id", target = "groupId")
  @Mapping(source = "category.id", target = "categoryId")
  ExpenseDTO toDTO(Expense expense);

  @BeanMapping(
      ignoreByDefault = true,
      nullValuePropertyMappingStrategy = NullValuePropertyMappingStrategy.IGNORE)
  @Mapping(target = "description", source = "description")
  @Mapping(target = "amount", source = "amount")
  @Mapping(target = "currency", source = "currency")
  @Mapping(target = "expenseDate", source = "expenseDate")
  @Mapping(target = "notes", source = "notes")
  @Mapping(target = "receiptUrl", source = "receiptUrl")
  void updateDetails(UpdateExpenseRequest request, @MappingTarget Expense expense);
}
